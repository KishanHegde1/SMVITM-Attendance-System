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
    format: Literal["preview", "xlsx"] = "preview"


def scope(filters, user):
    check(user["role"] in ("admin", "lecturer"))
    check(filters.start <= filters.end, "invalid_dates", 422)
    if user["role"] == "admin":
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
WHERE m.role='student' AND (%(dept)s::text IS NULL OR m.department=%(dept)s)
  AND (%(sem)s::text IS NULL OR p.data->>'semester'=%(sem)s)
  AND (%(student)s::uuid IS NULL OR m.auth_user_id=%(student)s)
GROUP BY m.auth_user_id,p.data
HAVING count(a.id)>0 OR (m.active AND m.department IS NOT NULL AND p.data IS NOT NULL)
ORDER BY department,semester,section,name,code
"""


def workbook(rows, filters, department):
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
        sheet.write_row(3, 0, ["Name","USN","Department","Semester","Section","Recorded","Attended",
                               "Absent","Pending","Attendance"], header)
        for i, width in enumerate([32,20,25,15,13,14,14,13,13,18]):
            sheet.set_column(i, i, width)
        for i, row in enumerate(rows, 4):
            sheet.write_row(i, 0, [row[k] for k in ("name","code","department","semester","section",
                                                     "total","attended","absent","pending")])
            if row["rate"] is not None:
                sheet.write_number(i, 9, row["rate"]/100, percent)
        sheet.freeze_panes(4, 2)
        sheet.autofilter(3, 0, len(rows)+3, 9)
        sheet.write(len(rows)+5, 0, "Attended includes late and on duty. Pending entries are excluded from the rate.")
    return output.getvalue()


@router.post("/reports")
def report(filters: Filters, user=Depends(actor), db=Depends(transaction)):
    dept = scope(filters, user)
    rows = db.execute(SUMMARY, dict(start=filters.start, end=filters.end, dept=dept,
                                   sem=str(filters.semester) if filters.semester else None,
                                   student=filters.student)).fetchall()
    for row in rows:
        verified = row["total"] - row["pending"]
        row["rate"] = round(100*row["attended"]/verified, 1) if verified else None
    if filters.format == "xlsx":
        return Response(workbook(rows, filters, dept),
                        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    departments = [r["name"] for r in db.execute("SELECT name FROM departments ORDER BY name")] if user["role"]=="admin" else [dept]
    return {"rows":rows,"departments":departments}
