"""Student attendance reports. Preview and downloads share the same scoped query."""
from datetime import date
from io import BytesIO
from typing import Literal
from uuid import UUID

import xlsxwriter
from fastapi import Depends, Response
from pydantic import BaseModel, ConfigDict, Field

from .academic import actor, check, router, transaction


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start: date
    end: date
    department: str | None = Field(default=None, min_length=1, max_length=100)
    semester: int | None = Field(default=None, ge=1, le=8, strict=True)
    student: UUID | None = None
    status: Literal["Present","Absent","Pending","Not marked"] | None = None
    format: Literal["preview", "xlsx"] = "preview"


def scope(filters, user):
    check(user["role"] in ("admin", "lecturer"))
    check(filters.start <= filters.end, "invalid_dates", 422)
    if user["role"] == "admin":
        check(filters.student is None and filters.status is None)
        return filters.department
    dept = user.get("department")
    check(dept and filters.department in (None, dept))
    return dept


SUMMARY = """
SELECT m.auth_user_id AS id,
       coalesce(nullif(p.data->>'name',''),m.display_name,split_part(m.approved_email,'@',1)) AS name,
       coalesce(p.data->>'code','') AS code, coalesce(m.department,'') AS department,
       coalesce(p.data->>'semester','') AS semester, coalesce(p.data->>'section','') AS section,
       count(a.id) AS total,
       count(*) FILTER (WHERE a.status IN ('Present','Late','On duty')) AS attended,
       count(*) FILTER (WHERE a.status='Absent') AS absent,
       count(*) FILTER (WHERE a.status='Review pending') AS pending
FROM members m LEFT JOIN profiles p ON p.member=m.auth_user_id
LEFT JOIN student_attendance a ON a.student=m.auth_user_id AND a.day BETWEEN %(start)s AND %(end)s
WHERE m.role='student' AND (%(start)s<>%(end)s OR (m.active AND p.data IS NOT NULL)) AND (%(dept)s::text IS NULL OR m.department=%(dept)s)
  AND (%(sem)s::text IS NULL OR p.data->>'semester'=%(sem)s)
  AND (%(student)s::uuid IS NULL OR m.auth_user_id=%(student)s)
GROUP BY m.auth_user_id,p.data
HAVING count(a.id)>0 OR (m.active AND m.department IS NOT NULL AND p.data IS NOT NULL)
ORDER BY department,semester,section,name,code
"""


# One attendance decision per student per day, regardless of the number of classes.
DEPARTMENTS = """
WITH roster AS (
 SELECT m.auth_user_id AS student,m.department FROM members m
 JOIN profiles p ON p.member=m.auth_user_id
 WHERE m.role='student' AND m.active AND m.department IS NOT NULL
 AND (%(sem)s::text IS NULL OR p.data->>'semester'=%(sem)s)
 AND (%(dept)s::text IS NULL OR m.department=%(dept)s)
), sizes AS (
 SELECT d.name AS department,count(r.student) AS total
 FROM departments d LEFT JOIN roster r ON r.department=d.name
 WHERE (%(dept)s::text IS NULL OR d.name=%(dept)s) GROUP BY d.name
), daily AS (
 SELECT r.department,a.day,r.student,
 CASE WHEN bool_or(a.status IN ('Present','Late','On duty')) THEN 'Present'
      WHEN bool_or(a.status='Review pending') THEN 'Pending' ELSE 'Absent' END AS status
 FROM roster r JOIN student_attendance a USING(student)
 WHERE a.day BETWEEN %(start)s AND %(end)s GROUP BY r.department,a.day,r.student
), days AS (
 SELECT DISTINCT day FROM daily UNION SELECT %(start)s::date WHERE %(start)s=%(end)s
)
SELECT s.department,d.day,s.total,
 count(*) FILTER(WHERE a.status='Present') AS attended,
 count(*) FILTER(WHERE a.status='Absent') AS absent,
 count(*) FILTER(WHERE a.status='Pending') AS pending,
 s.total-count(a.student) AS unmarked
FROM sizes s CROSS JOIN days d LEFT JOIN daily a ON a.department=s.department AND a.day=d.day
GROUP BY s.department,d.day,s.total ORDER BY d.day DESC,s.department
"""


def daily_status(row):
    if row["attended"]:
        return "Present"
    if row["pending"]:
        return "Pending"
    return "Absent" if row["absent"] else "Not marked"


def workbook(rows, filters, department, anonymous=False):
    output = BytesIO()
    with xlsxwriter.Workbook(output, {"in_memory": True, "strings_to_formulas": False,
                                        "strings_to_urls": False}) as book:
        sheet = book.add_worksheet("Student attendance")
        title = book.add_format({"bold": True, "font_size": 15, "font_color": "#FFFFFF", "bg_color": "#17483D"})
        header = book.add_format({"bold": True, "bg_color": "#DDEFE8"})
        percent = book.add_format({"num_format": "0.0%"})
        sheet.merge_range("A1:J1", "SMVITM | Student attendance", title)
        sheet.set_row(0, 28)
        sheet.merge_range("A2:J2", f"{filters.start} to {filters.end} | {department or 'All departments'} | "
                          f"Semester {filters.semester or 'All'} | IST")
        if anonymous:
            keys = ["day","department","total","attended","absent","pending","unmarked"]
            labels = ["Date (IST)","Department","Students","Present","Absent","Pending","Not marked"]
            note = "Present / active students. Each student counts once per day. Roster and semester are current."
        else:
            keys = ["name","code","department","semester","section","total","attended","absent","pending"]
            labels = ["Name","USN","Department","Semester","Section","Recorded","Attended","Absent","Pending"]
            if filters.start == filters.end:
                keys.append("status")
                labels.append("Daily status")
            note = "Late and on duty count as attended. Pending entries are excluded from the record rate."
        sheet.write_row(3,0,labels+["Attendance"],header)
        for i,label in enumerate(labels+["Attendance"]):
            sheet.set_column(i,i,32 if label in ("Name","Department") else 18)
        for i,row in enumerate(rows,4):
            sheet.write_row(i,0,[str(row[k]) if k=="day" else daily_status(row) if k=="status" else row[k] for k in keys])
            if row["rate"] is not None:
                sheet.write_number(i,len(keys),row["rate"]/100,percent)
        sheet.freeze_panes(4,2)
        sheet.autofilter(3,0,len(rows)+3,len(keys))
        sheet.write(len(rows)+5,0,note)
    return output.getvalue()


@router.post("/reports")
def report(filters: Filters, user=Depends(actor), db=Depends(transaction)):
    dept = scope(filters, user)
    anonymous = user["role"]=="admin"
    check(not filters.status or filters.start==filters.end,"single_day_required",422)
    rows = db.execute(DEPARTMENTS if anonymous else SUMMARY, dict(start=filters.start, end=filters.end, dept=dept,
                                   sem=str(filters.semester) if filters.semester else None,
                                   student=filters.student)).fetchall()
    for row in rows:
        verified = row["total"] if anonymous else row["total"] - row["pending"]
        if not anonymous and filters.start==filters.end:
            row["status"]=daily_status(row)
        row["rate"] = round(100*row["attended"]/verified, 1) if verified else None
    if filters.status:
        rows=[row for row in rows if row["status"]==filters.status]
    if filters.format == "xlsx":
        return Response(workbook(rows, filters, dept, anonymous),
                        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    departments = [r["name"] for r in db.execute("SELECT name FROM departments ORDER BY name")] if user["role"]=="admin" else [dept]
    return {"rows":rows,"departments":departments}
