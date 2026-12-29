from contextlib import contextmanager
"""Academic APIs. All queries run in the authenticated member's transaction."""
import json
import os
from datetime import date, datetime, timedelta, timezone
from math import dist
from typing import Literal
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException
from psycopg.errors import UniqueViolation
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, FiniteFloat, ConfigDict

from .settings import connect

router = APIRouter(prefix="/api/academic")
IST = timezone(timedelta(hours=5, minutes=30))


def check(condition, message="forbidden", status=403):
    if not condition:
        raise HTTPException(status, message)


def transaction():
    try:
        with connect() as db:
            db.row_factory = dict_row
            db.execute("SET LOCAL search_path TO pg_catalog, smvitm")
            yield db
    except UniqueViolation:
        raise HTTPException(409, "duplicate_record") from None


transaction_context = contextmanager(transaction)

def actor():
    raise HTTPException(403)


def audit(db, user, action, detail):
    db.execute("INSERT INTO academic_audit(actor,action,detail) VALUES (%s,%s,%s)",
               (user["id"], action, str(detail)))


def notify(db, recipient, title, detail, page="attendance"):
    db.execute("INSERT INTO notifications(recipient,title,detail,page) VALUES (%s,%s,%s,%s)",
               (recipient, title, detail, page))


def coverage_today(db):
    day = datetime.now(IST).date().isoformat()
    return {str(r["requester"]): str(r["alternate"]) for r in db.execute("""
        SELECT requester,alternate FROM leave_requests WHERE data->>'status'='Approved'
          AND data->>'start'<=%s AND data->>'end'>=%s""",(day,day))}


def timetable(db, department=None):
    return db.execute("""
        SELECT c.id::text, subject title, code, kind, room, days, faculty::text "facultyId",
          to_char(starts,'HH24:MI') time, to_char(ends,'HH24:MI') "end",
          ARRAY(SELECT student::text FROM enrollments JOIN members st ON st.auth_user_id=student WHERE class_id=c.id AND st.department=m.department AND st.active AND st.role='student') students
        FROM classes c JOIN members m ON m.auth_user_id=c.faculty
        WHERE c.active AND m.active AND m.role='lecturer' AND (%s::text IS NULL OR m.department=%s) ORDER BY starts
    """,(department,department)).fetchall()


@router.get("")
def snapshot(user=Depends(actor), db=Depends(transaction)):
    uid, role = user["id"], user["role"]
    check(role in ("student", "admin", "lecturer"))
    admin = role == "admin"
    dept = None if admin else user["department"]
    check(admin or dept)
    classes = timetable(db,dept)
    general = role == "lecturer" and not classes
    substitutes = coverage_today(db)
    for c in classes:
        c["substitute"] = substitutes.get(c["facultyId"])
    roster = {uid}
    if role == "student":
        classes = [c for c in classes if uid in c["students"]]
        for c in classes:
            roster.add(c["facultyId"])
            c["students"] = [uid]
    elif not admin:
        for c in classes:
            if uid in (c["facultyId"], c["substitute"]):
                roster.update(c["students"])
            else:
                c["students"] = []
    if general:
        # Only include students already marked by this lecturer today.
        roster.update(r["id"] for r in db.execute("""
            SELECT student::text id FROM student_attendance JOIN members ON auth_user_id=student WHERE class_id IS NULL AND department=%s
            AND marked_by=%s AND day=(now() AT TIME ZONE 'Asia/Kolkata')::date
        """,(dept,uid)))
    users = []
    for row in db.execute("""
        SELECT auth_user_id::text id,approved_email email,display_name,role,active,data,department
        FROM members LEFT JOIN profiles ON member=auth_user_id WHERE role!='handler' AND (%s OR department=%s)
    """,(admin,dept)):
        own = row["id"] == uid
        if not admin and row["id"] not in roster and (role == "student" or row["role"] == "student"):
            continue
        profile = row.pop("data") or {}
        name = row.pop("display_name") or (user["name"] if own else row["email"].split("@")[0])
        info = dict(name=name, phone="", department="", code="", semester="", section="", designation="")
        info.update(profile)
        if not (admin or own):
            row["email"] = info["phone"] = ""
        row["department"]=row["department"] or ""
        users.append({**info, **row})
    attendance = db.execute("""
        SELECT a.id,student "userId",COALESCE(class_id::text,'general') "classId",day date,
          to_char(recorded_at AT TIME ZONE 'Asia/Kolkata','HH24:MI') time,
          status,COALESCE(subject,'General attendance') activity,method FROM student_attendance a LEFT JOIN classes c ON c.id=class_id
        WHERE %s OR (student=%s AND %s) OR ((faculty=%s OR a.marked_by=%s) AND %s AND student IN (SELECT auth_user_id FROM members WHERE department=%s)) ORDER BY recorded_at DESC
    """, (admin, uid, role=="student", uid, uid, role == "lecturer",dept)).fetchall()
    requests = db.execute("""SELECT data FROM leave_requests
        WHERE %s OR requester=%s OR alternate=%s ORDER BY created_at DESC""", (admin, uid, uid))
    notices = db.execute("""SELECT id,recipient "userId",title,detail text,page,seen read,
        created_at date FROM notifications WHERE recipient=%s ORDER BY created_at DESC""", (uid,))
    logs = db.execute("""SELECT id,actor,action,detail,created_at date FROM academic_audit
        ORDER BY created_at DESC LIMIT 500""").fetchall() if admin else []
    if role == "student":
        db.execute("DELETE FROM student_face_templates WHERE student=%s AND expires_at<=now()", (uid,))
    templates = db.execute("""SELECT student::text id FROM student_face_templates
        WHERE expires_at>now() AND student=ANY(%s::uuid[])""", (list(roster),))
    general_count = db.execute("""SELECT count(*) n FROM student_face_templates f
        JOIN members m ON m.auth_user_id=f.student
        WHERE m.active AND m.role='student' AND f.expires_at>now() AND m.department=%s""",(dept,)).fetchone()["n"] if general else None
    return dict(version=1, generalCount=general_count, users=users, duties=classes, attendance=attendance,
                requests=[r["data"] for r in requests], notices=notices.fetchall(), audit=logs,
                templates=[r["id"] for r in templates])


class Profile(BaseModel):
    model_config = ConfigDict(str_max_length=120, str_strip_whitespace=True)
    name: str = Field(min_length=1)
    phone: str
    code: str
    department: str
    semester: str
    section: str
    designation: str


@router.post("/profile")
def profile(p: Profile, user=Depends(actor), db=Depends(transaction)):
    check(user["role"] in ("student", "lecturer"))
    check(p.department==user["department"] and p.code.strip(),"invalid_profile",422)
    old=db.execute("SELECT data FROM profiles WHERE member=%s FOR UPDATE",(user["id"],)).fetchone()
    check(not old or old["data"].get("code","").upper()==p.code.upper(),"id_locked",403)
    db.execute("""INSERT INTO profiles VALUES (%s,%s)
        ON CONFLICT(member) DO UPDATE SET data=excluded.data""", (user["id"], Jsonb(p.model_dump())))
    audit(db, user, "Profile updated", user["id"])
    return {"ok": True}


class ClassInput(BaseModel):
    model_config = ConfigDict(str_max_length=120, str_strip_whitespace=True)
    facultyId: UUID
    students: set[UUID] = Field(min_length=1)
    title: str = Field(min_length=1)
    code: str = Field(min_length=1)
    kind: Literal["Lecture", "Laboratory"]
    room: str
    days: set[int] = Field(min_length=1)
    time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    end: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")


@router.post("/classes")
def create_class(c: ClassInput, user=Depends(actor), db=Depends(transaction)):
    check(user["role"] == "admin")
    check(c.time < c.end and c.days <= set(range(7)), "invalid_schedule", 422)
    db.execute("LOCK TABLE classes IN SHARE ROW EXCLUSIVE MODE")
    ids = list(c.students)
    check(db.execute("""SELECT count(*) n FROM members WHERE active AND department=(SELECT department FROM members WHERE auth_user_id=%s) AND
        ((auth_user_id=%s AND role='lecturer') OR (auth_user_id=ANY(%s) AND role='student'))""",
        (c.facultyId,c.facultyId, ids)).fetchone()["n"] == len(ids)+1, "invalid_roster", 422)
    for other in timetable(db):
        if c.days.intersection(other["days"]) and c.time < other["end"] and other["time"] < c.end:
            check(str(c.facultyId) != other["facultyId"] and not set(map(str, ids)).intersection(other["students"])
                  and (not c.room or c.room != other["room"]), "schedule_conflict", 409)
    cid = db.execute("""INSERT INTO classes(faculty,subject,code,room,kind,days,starts,ends)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
        (c.facultyId,c.title,c.code,c.room,c.kind,list(c.days),c.time,c.end)).fetchone()["id"]
    db.execute("INSERT INTO enrollments SELECT %s,unnest(%s::uuid[])", (cid,ids))
    audit(db,user,"Class scheduled",cid)
    return {"id":cid}


@router.post("/classes/{cid}/archive")
def archive(cid: UUID, user=Depends(actor), db=Depends(transaction)):
    check(user["role"] == "admin")
    check(db.execute("UPDATE classes SET active=false WHERE id=%s AND active",(cid,)).rowcount)
    audit(db,user,"Class archived",cid)
    return {"ok":True}


@router.post("/read")
def read(ids: list[UUID], user=Depends(actor), db=Depends(transaction)):
    db.execute("UPDATE notifications SET seen=true WHERE recipient=%s AND id=ANY(%s::uuid[])",
               (user["id"],ids))
    return {"ok":True}


class Samples(BaseModel):
    classId: UUID
    samples: list[list[FiniteFloat]] = Field(min_length=3,max_length=3)


class Enrollment(Samples):
    student: UUID
    consent: Literal[True]


def validate_samples(samples):
    check(all(len(s)==128 and all(abs(v)<5 for v in s) and any(s) for s in samples)
          and all(dist(s,samples[0])<=0.4 for s in samples), "invalid_samples",422)


def cipher():
    try:
        return Fernet(os.environ.get("FACE_TEMPLATE_KEY","").encode())
    except (ValueError,TypeError):
        raise HTTPException(503,"face_key_unavailable") from None


def authorized_class(db,user,cid):
    check(user["role"]=="lecturer")
    row = db.execute("""SELECT subject,days,faculty FROM classes WHERE id=%s AND faculty IN (SELECT auth_user_id FROM members WHERE department=%s)
                      AND active FOR SHARE""",(cid,user["department"])).fetchone()
    check(row)
    owner = str(row["faculty"])
    check(coverage_today(db).get(owner,owner)==user["id"])
    roster = {r["student"] for r in db.execute("""SELECT student FROM enrollments
        JOIN members ON auth_user_id=student WHERE class_id=%s AND active AND role='student' AND department=%s""",(cid,user['department']))}
    return row,roster


def templates(db, key, roster=None):
    query = "SELECT student,encrypted_samples FROM student_face_templates WHERE expires_at>now()"
    params = ()
    if roster is not None:
        query += " AND student=ANY(%s::uuid[])"
        params = (list(roster),)
    yield from decode_templates(db.execute(query,params), key)


def decode_templates(rows, key):
    for row in rows:
        try:
            payload = json.loads(key.decrypt(bytes(row["encrypted_samples"])))
        except InvalidToken:
            raise HTTPException(503,"face_key_mismatch") from None
        check(payload["student"]==str(row["student"]),"template_mismatch",503)
        yield row["student"],payload["samples"]


def match(samples, candidates):
    candidates = list(candidates)
    winner = None
    for sample in samples:
        ranked = sorted((sum(dist(sample,t) for t in ts)/len(ts),uid) for uid,ts in candidates)
        if not ranked or ranked[0][0]>=0.48 or (len(ranked)>1 and ranked[1][0]-ranked[0][0]<0.08):
            return None
        if winner and winner!=ranked[0][1]:
            return None
        winner = ranked[0][1]
    return winner


@router.post("/faces")
def enroll(p: Enrollment,user=Depends(actor),db=Depends(transaction)):
    _, roster = authorized_class(db,user,p.classId)
    check(p.student in roster)
    return save_template(db, user, p.student, p.samples)


class SelfEnrollment(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    samples: list[list[FiniteFloat]] = Field(min_length=3,max_length=3)
    consent: bool


@router.post("/faces/self")
def register_self(p: SelfEnrollment, user=Depends(actor), db=Depends(transaction)):
    check(user["role"] == "student")
    check(p.consent, "consent_required", 422)
    return save_template(db, user, UUID(user["id"]), p.samples)


def save_template(db, user, student, samples):
    validate_samples(samples)
    key = cipher()
    db.execute("LOCK TABLE student_face_templates IN SHARE ROW EXCLUSIVE MODE")
    db.execute("DELETE FROM student_face_templates WHERE expires_at<=now()")
    for uid,ts in templates(db,key):
        check(uid!=student and all(sum(dist(s,t) for t in ts)/3>=0.48 for s in samples),
              "already_enrolled",409)
    data = key.encrypt(json.dumps(dict(student=str(student),samples=samples)).encode())
    db.execute("""INSERT INTO student_face_templates(student,encrypted_samples,enrolled_by)
                  VALUES (%s,%s,%s)""",(student,data,user["id"]))
    audit(db,user,"Face enrolled with consent",student)
    notify(db,student,"Face registered","You can remove your template from your profile.","profile")
    return {"ok":True}


@router.post("/faces/{student}/remove")
def remove(student: UUID,user=Depends(actor),db=Depends(transaction)):
    check(user["role"]=="admin" or (user["role"]=="student" and str(student)==user["id"]))
    db.execute("DELETE FROM student_face_templates WHERE student=%s",(student,))
    audit(db,user,"Face template removed",student)
    return {"ok":True}


Status = Literal["Present","Late","Absent","Review pending","On duty"]


def record(db,user,cid,student,subject,status,method):
    row = db.execute("""INSERT INTO student_attendance(student,class_id,marked_by,status,method)
        VALUES (%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING id, recorded_at""",
        (student,cid,user["id"],status,method)).fetchone()
    if row:
        with db.pipeline():
            audit(db,user,"Student attendance: "+method,row["id"])
            notify(db,student,"Attendance recorded",f"{subject}: {status}")
    else:
        existing = db.execute("""SELECT status, recorded_at FROM student_attendance WHERE student=%s AND class_id IS NOT DISTINCT FROM %s
            AND day=(now() AT TIME ZONE 'Asia/Kolkata')::date""",(student,cid)).fetchone()
        check(existing and existing["status"]==status,"review_required",409)
    saved = row or existing
    return {"student":student, "duplicate":not row, "recordedAt":saved["recorded_at"].astimezone(IST)}


def scheduled(session):
    check(datetime.now(IST).isoweekday()%7 in session["days"],"not_scheduled_today",409)


class ScanSamples(Samples):
    classId: UUID | Literal["general"]


def general_scan(db,user,samples):
    # Serialize against timetable creation so stale clients cannot bypass class rules.
    db.execute("LOCK TABLE classes IN SHARE MODE")
    check(not timetable(db,user["department"]), "timetable_active", 409)
    rows = db.execute("""
        SELECT f.student,f.encrypted_samples,COALESCE(p.data->>'name',m.display_name) display_name,
               split_part(m.approved_email,'@',1) fallback,p.data->>'code' code
        FROM student_face_templates f JOIN members m ON m.auth_user_id=f.student
        LEFT JOIN profiles p ON p.member=f.student
        WHERE m.active AND m.role='student' AND f.expires_at>now() AND m.department=%s
    """,(user["department"],)).fetchall()
    student = match(samples,decode_templates(rows,cipher()))
    if not student:
        return {"student":None}
    person = next(r for r in rows if r["student"]==student)
    result = record(db,user,None,student,"General attendance","Present","face")
    return {**result,"name":person["display_name"] or person["fallback"],"code":person["code"] or ""}


@router.post("/scan")
def scan(p: ScanSamples,user=Depends(actor),db=Depends(transaction, scope="function")):
    check(user["role"]=="lecturer")
    validate_samples(p.samples)
    day = datetime.now(IST).date().isoformat()
    if p.classId == "general":
        return general_scan(db,user,p.samples)
    # Reject unauthorized classes before returning any encrypted samples.
    rows = db.execute("""
        SELECT c.subject,c.days,t.student,t.encrypted_samples
        FROM classes c
        LEFT JOIN LATERAL (
            SELECT f.student,f.encrypted_samples
            FROM enrollments e JOIN members m ON m.auth_user_id=e.student
            JOIN student_face_templates f ON f.student=e.student
            WHERE e.class_id=c.id AND m.active AND m.role='student' AND f.expires_at>now() AND m.department=%s
        ) t ON true
        WHERE c.id=%s AND c.active AND c.faculty IN (SELECT auth_user_id FROM members WHERE department=%s) AND COALESCE((
            SELECT alternate FROM leave_requests WHERE requester=c.faculty
            AND data->>'status'='Approved' AND data->>'start'<=%s AND data->>'end'>=%s
        ),c.faculty)=%s FOR SHARE OF c
    """,(user["department"],p.classId,user["department"],day,day,user["id"])).fetchall()
    check(rows)
    session = rows[0]
    scheduled(session)
    student = match(p.samples,decode_templates((r for r in rows if r["student"]),cipher()))
    if not student:
        return {"student":None}
    return record(db,user,p.classId,student,session["subject"],"Present","face")


class Manual(BaseModel):
    student: UUID
    classId: UUID
    status: Status


@router.post("/attendance")
def manual(p: Manual,user=Depends(actor),db=Depends(transaction)):
    session,roster = authorized_class(db,user,p.classId)
    scheduled(session)
    check(p.student in roster)
    return record(db,user,p.classId,p.student,session["subject"],p.status,"manual")


class Correction(BaseModel):
    id: UUID
    status: Status
    previous: Status
    reason: str = Field(min_length=10,max_length=1000)


@router.post("/correct")
def correct(p: Correction,user=Depends(actor),db=Depends(transaction)):
    check(user["role"]=="admin")
    row = db.execute("""UPDATE student_attendance SET status=%s WHERE id=%s AND status=%s
        RETURNING student""",(p.status,p.id,p.previous)).fetchone()
    check(row,"record_changed",409)
    audit(db,user,"Attendance correction",f"{p.id}: {p.previous} to {p.status}. {p.reason}")
    notify(db,row["student"],"Attendance updated",f"{p.status}: {p.reason}")
    return {"ok":True}


class Leave(BaseModel):
    id: UUID
    userId: UUID
    alternateId: UUID
    type: Literal["Leave","On duty","Permission","Official visit"]
    start: date
    end: date
    reason: str = Field(min_length=10,max_length=1000)
    status: Literal["Pending","Approved","Returned","Cancelled","Rejected"]
    alternateStatus: Literal["Pending","Accepted","Declined"]
    decision: str = Field(default="",max_length=1000)


def coverage(db,p):
    classes = timetable(db)
    requester,alternate = str(p.userId),str(p.alternateId)
    others = [r["data"] for r in db.execute("SELECT data FROM leave_requests WHERE id<>%s",(p.id,))]
    for offset in range((p.end-p.start).days+1):
        day = p.start+timedelta(days=offset)
        covering = {requester,alternate}
        for r in others:
            if not r["start"]<=day.isoformat()<=r["end"] or r["status"] not in ("Pending","Approved"):
                continue
            check(r["userId"] not in (requester,alternate),"overlapping_leave",409)
            if r["alternateStatus"]=="Accepted":
                check(r["alternateId"]!=requester,"coverage_commitment",409)
                if r["alternateId"]==alternate:
                    covering.add(r["userId"])
        slots = sorted((c["time"],c["end"]) for c in classes
                       if c["facultyId"] in covering and day.isoweekday()%7 in c["days"])
        check(len(slots)<=6 and all(a[1]<=b[0] for a,b in zip(slots,slots[1:])),
              "coverage_conflict",409)


@router.post("/leave")
def leave(p: Leave,user=Depends(actor),db=Depends(transaction)):
    uid = user["id"]
    check(user["role"] in ("lecturer","admin"))
    db.execute("LOCK TABLE leave_requests IN SHARE ROW EXCLUSIVE MODE")
    row = db.execute("SELECT data FROM leave_requests WHERE id=%s",(p.id,)).fetchone()
    data = p.model_dump(mode="json")
    if not row:
        check(user["role"]=="lecturer" and data["userId"]==uid and
              p.status==p.alternateStatus=="Pending" and not p.decision)
        check(datetime.now(IST).date()<=p.start<=p.end<=p.start+timedelta(days=30),"invalid_dates",422)
    else:
        old = row["data"]
        check(old["status"]=="Pending" and all(old[k]==v for k,v in data.items()
              if k not in ("decision","status","alternateStatus")),"request_changed",409)
        unchanged = old["alternateStatus"]==p.alternateStatus
        if user["role"]=="admin":
            check(unchanged and (p.status in ("Rejected","Returned") or
                  (p.status=="Approved" and p.alternateStatus=="Accepted")))
        elif uid==data["userId"]:
            check(unchanged and p.status=="Cancelled")
        else:
            check(uid==data["alternateId"] and old["alternateStatus"]=="Pending" and
                  (p.status,p.alternateStatus) in (("Pending","Accepted"),("Returned","Declined")))
    if p.status in ("Approved","Pending"):
        check(db.execute("""SELECT count(*) n FROM members WHERE role='lecturer' AND active
                         AND auth_user_id IN (%s,%s) AND department=(SELECT department FROM members WHERE auth_user_id=%s)""",(p.userId,p.alternateId,p.userId)).fetchone()["n"]==2)
        coverage(db,p)
    db.execute("""INSERT INTO leave_requests(id,requester,alternate,data) VALUES (%s,%s,%s,%s)
        ON CONFLICT(id) DO UPDATE SET data=excluded.data""",(p.id,p.userId,p.alternateId,Jsonb(data)))
    detail = f"{p.type} {p.start} to {p.end}: {p.status}, alternate {p.alternateStatus}"
    audit(db,user,"Leave request",f"{p.id} {detail}")
    for r in db.execute("""SELECT auth_user_id id FROM members WHERE active AND auth_user_id<>%s
        AND (role='admin' OR auth_user_id IN (%s,%s))""",(uid,p.userId,p.alternateId)):
        notify(db,r["id"],"Request updated",detail,"requests")
    return {"ok":True}
