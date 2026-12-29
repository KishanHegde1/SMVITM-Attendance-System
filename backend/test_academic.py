"""Run integration tests only against an empty disposable PostgreSQL database."""
import os
import unittest
from unittest.mock import patch
from uuid import uuid4
from datetime import datetime

from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
import psycopg

with patch.dict(os.environ, DATABASE_URL="postgresql://example.invalid/test",
                NEON_AUTH_URL="https://test.invalid/db/auth"):
    from . import main, academic as a


class Matching(unittest.TestCase):
    def test_matching(self):
        x = [[0.1]*128]*3
        y = [[0.2]*128]*3
        self.assertEqual(a.match(x,[("A",x)]),"A")
        self.assertIsNone(a.match(x,[("A",x),("B",x)]))
        self.assertIsNone(a.match(x,[("B",y)]))
        self.assertIsNone(a.match([x[0],y[0],x[0]],[("A",x),("B",y)]))
        for bad in ([[0]*128]*3,[[1]*127]*3,[x[0],y[0],x[0]]):
            with self.assertRaises(a.HTTPException):
                a.validate_samples(bad)


class StudentEnrollment(unittest.TestCase):
    def test_account_binding(self):
        user = {"role":"student", "id":str(uuid4())}
        data = {"samples":[[0.1]*128]*3, "consent":True}
        from fastapi import FastAPI
        app = FastAPI()
        app.include_router(a.router)
        app.dependency_overrides[a.actor] = lambda: user
        app.dependency_overrides[a.transaction] = lambda: None
        client = TestClient(app)
        with patch.object(a,"save_template",return_value={"ok":True}) as save:
            def post(**changes):
                return client.post("/api/academic/faces/self",json={**data,**changes}).status_code
            self.assertEqual(post(student=str(uuid4())),422)
            self.assertEqual(post(consent=False),422)
            self.assertEqual(post(),200)
            save.assert_called_once_with(None,user,a.UUID(user["id"]),data["samples"])
            user["role"]="lecturer"
            self.assertEqual(post(),403)


@unittest.skipUnless(os.getenv("SMVITM_TEST_DB"),"requires disposable PostgreSQL")
class Workflows(unittest.TestCase):
    def test_workflows(self):
        url = os.environ["SMVITM_TEST_DB"]
        def connection():
            return psycopg.connect(url)
        roles = ["admin","lecturer","lecturer","student","student"]
        people = [dict(id=str(uuid4()),role=r,name="Test",department="Science" if i!=4 else "ML") for i,r in enumerate(roles)]
        admin,teacher,other,student,outsider = [m["id"] for m in people]
        with connection() as db:
            db.execute('CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY)')
            for _ in range(2):
                db.execute((main.ROOT/"schema.sql").read_text(encoding="utf-8-sig"))
            for i,m in enumerate(people):
                db.execute('INSERT INTO neon_auth."user" VALUES(%s)',(m["id"],))
                db.execute("INSERT INTO smvitm.members(auth_user_id,role,approved_email,department) VALUES(%s,%s,%s,%s)",
                           (m["id"],m["role"],f"user{i}@example.invalid",m["department"]))
        client=TestClient(main.app)
        def request(i,path="",body=None,status=200):
            with patch.dict(main.app.dependency_overrides,{a.actor:lambda:people[i]}):
                url="/api/academic"+path
                r=client.get(url) if body is None else client.post(url,json=body)
                self.assertEqual(r.status_code,status,r.text[:300])
                return r.json()
        with patch.object(a,"connect",connection), patch.dict(os.environ,FACE_TEMPLATE_KEY=Fernet.generate_key().decode()):
            c=dict(title="Science",code="SCI",room="A",days=list(range(7)),time="09:00",end="10:00",
                   facultyId=teacher,students=[student],kind="Lecture")
            general = dict(classId="general", samples=[[0.1]*128]*3)
            request(3,"/faces/self",dict(samples=general["samples"],consent=True))
            self.assertEqual(request(1)["generalCount"],1)
            request(3,"/scan",general,403)
            self.assertFalse(request(1,"/scan",general)["duplicate"])
            self.assertTrue(request(1,"/scan",general)["duplicate"])
            self.assertEqual(request(3)["attendance"][0]["activity"],"General attendance")
            request(3,"/faces/"+student+"/remove",{})
            request(0,"/classes",dict(c,students=[outsider]),422)
            request(3,"/profile",dict(name="Test",phone="",semester="1",section="A",department="ML",code="S1",designation=""),422)
            self.assertNotIn(outsider,str(request(1)))
            request(1,"/classes",c,403)
            cid=request(0,"/classes",c)["id"]
            request(1,"/scan",general,409)
            request(0,"/classes",c,409)
            self.assertFalse(request(4)["duties"])
            request(3,"/profile",dict(name="Test",phone="",semester="1",section="A",department="Science",code="S1",designation=""))
            face=dict(classId=cid,samples=[[0.1]*128]*3,student=student,consent=True)
            request(2,"/faces",face,403)
            request(1,"/faces",dict(face,student=outsider),403)
            request(1,"/faces",dict(face,consent=False),422)
            request(1,"/faces",face)
            request(1,"/faces",face,409)
            self.assertEqual(request(3)["templates"],[student])
            first = request(1,"/scan",face)
            repeat = request(1,"/scan",face)
            self.assertFalse(first["duplicate"])
            self.assertTrue(repeat["duplicate"])
            self.assertEqual(first["recordedAt"], repeat["recordedAt"])
            self.assertFalse(request(4)["attendance"])
            self.assertFalse(request(2)["attendance"])
            record=request(3)["attendance"][0]
            correction=dict(id=record["id"],previous="Present",status="Late",reason="Verified by principal")
            request(3,"/correct",correction,403)
            request(0,"/correct",correction)
            request(1,"/scan",face,409)
            request(3,"/read",[n["id"] for n in request(3)["notices"]])
            self.assertTrue(all(n["read"] for n in request(3)["notices"]))
            request(4,"/faces/"+student+"/remove",{},403)
            request(3,"/faces/"+student+"/remove",{})
            self.assertIsNone(request(1,"/scan",face)["student"])
            day=datetime.now(a.IST).date().isoformat()
            leave=dict(id=str(uuid4()),userId=teacher,alternateId=other,start=day,end=day,
                       status="Pending",alternateStatus="Pending",type="Leave",reason="Test request only")
            request(1,"/leave",leave)
            request(0,"/leave",dict(leave,status="Approved"),403)
            leave["alternateStatus"]="Accepted"
            request(2,"/leave",leave)
            request(0,"/leave",dict(leave,status="Approved"))
            self.assertEqual(request(1)["requests"][0]["status"],"Approved")
            self.assertTrue(request(0)["audit"])
            self.assertIn(student,request(2)["duties"][0]["students"])
            request(1,"/scan",face,403)
            second=request(0,"/classes",dict(c,time="12:00",end="13:00"))["id"]
            request(2,"/attendance",dict(classId=second,student=student,status="Absent"))
            request(2,"/faces",face)
            with connection() as db:
                db.execute("UPDATE smvitm.student_face_templates SET expires_at=now()-interval '1 day'")
            self.assertFalse(request(3)["templates"])
            request(0,"/classes/"+second+"/archive",{})
            request(0,"/classes/"+cid+"/archive",{})
            self.assertFalse(request(3)["duties"])
            self.assertEqual(len(request(3)["attendance"]),3)

class Reporting(unittest.TestCase):
    def test_report_scope(self):
        from .reports import Filters, scope
        filters = Filters(start="2026-01-01",end="2026-01-31")
        lecturer = {"role":"lecturer","department":"AI & ML"}
        self.assertEqual(scope(filters,lecturer),"AI & ML")
        self.assertIsNone(scope(filters,{"role":"admin"}))
        filters.department="AI & DS"
        for role in [lecturer,{"role":"student"},{"role":"handler"}]:
            with self.assertRaises(a.HTTPException):
                scope(filters,role)
        filters.start=a.date(2026,2,1)
        with self.assertRaises(a.HTTPException):
            scope(filters,{"role":"admin"})

    def test_export_is_a_workbook_with_literal_names(self):
        from .reports import Filters, workbook
        from io import BytesIO
        from zipfile import ZipFile
        row=dict(name="=1+1",code="001",department="EC",semester="2",section="A",
                 total=3,attended=1,absent=1,pending=1,rate=50)
        data=workbook([row], Filters(start="2026-01-01",end="2026-01-01"),"EC")
        with ZipFile(BytesIO(data)) as book:
            self.assertNotIn(b"<f>",book.read("xl/worksheets/sheet1.xml"))
            self.assertIn(b"=1+1",book.read("xl/sharedStrings.xml"))

    def test_daily_status_and_anonymous_export(self):
        from .reports import daily_status, Filters, workbook, scope
        from io import BytesIO
        from zipfile import ZipFile
        row=dict(day="2026-01-01",name="Private student",department="EC",total=20,
                 attended=13,absent=4,pending=1,unmarked=2,rate=65)
        for status in ("Present","Pending","Absent","Not marked"):
            self.assertEqual(daily_status(row),status)
            if status=="Present": row["attended"]=0
            elif status=="Pending": row["pending"]=0
            elif status=="Absent": row["absent"]=0
        filters=Filters(start=row["day"],end=row["day"])
        row.update(attended=13,pending=1,absent=4)
        with ZipFile(BytesIO(workbook([row],filters,"EC",True))) as book:
            self.assertNotIn(b"Private student",book.read("xl/sharedStrings.xml"))
        filters.student=uuid4()
        with self.assertRaises(a.HTTPException):
            scope(filters,{"role":"admin"})

    def test_reused_face_sample_blocked(self):
        from unittest.mock import MagicMock
        db=MagicMock()
        sample=[0.1]*128
        other=[0.134]*128
        with patch.object(a,"cipher"),patch.object(a,"templates",return_value=[(uuid4(),[sample]*3)]):
            with self.assertRaises(a.HTTPException) as err:
                a.save_template(db,{},uuid4(),[other,other,sample])
            self.assertEqual(err.exception.status_code,409)
