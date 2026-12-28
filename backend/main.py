"""SMVITM authentication boundary. Neon handles passwords and OAuth."""
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

import jwt
import psycopg
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from jwt.exceptions import PyJWKClientConnectionError

from . import academic
from .settings import AUTH_URL, ORIGIN, ROOT, connect

app = FastAPI(title="SMVITM")
keys = jwt.PyJWKClient(f"{AUTH_URL}/.well-known/jwks.json", timeout=8)
bearer = HTTPBearer(auto_error=False)


@app.middleware("http")
async def private_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/auth/config")
def auth_config():
    return {"authUrl": AUTH_URL}


def verified_subject(token: str) -> UUID:
    try:
        key = keys.get_signing_key_from_jwt(token)
        claims = jwt.decode(token, key.key, algorithms=["EdDSA"], issuer=ORIGIN,
                            audience=ORIGIN, options={"require": ["sub", "iat", "exp"]})
        return UUID(claims["sub"])
    except PyJWKClientConnectionError:
        raise HTTPException(503, "auth_unavailable") from None
    except (jwt.PyJWTError, ValueError, TypeError, AttributeError):
        raise HTTPException(401, "invalid_session") from None


# Session creation time comes from Neon. Token refreshes never reset the 24-hour cap.
SESSION_QUERY = """
SELECT u.id, coalesce(m.display_name,u.name), u.email, u."emailVerified", u.banned, m.role, m.active,
       LEAST(s."expiresAt", s."createdAt" + interval '24 hours') AS deadline,
       now() AS server_time
FROM neon_auth.session s
JOIN neon_auth."user" u ON u.id = s."userId"
LEFT JOIN smvitm.members m ON m.auth_user_id = u.id AND m.approved_email = lower(u.email)
WHERE s.id = %s AND s."userId" = %s
"""


def current_session(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                   x_session_id: str = Header(default="")):
    if not credentials:
        raise HTTPException(401, "invalid_session")
    try:
        session_id = UUID(x_session_id)
    except ValueError:
        raise HTTPException(401, "invalid_session") from None
    subject = verified_subject(credentials.credentials)
    try:
        with connect() as db:
            db.autocommit = True  # Single read, no extra BEGIN/COMMIT round trips.
            row = db.execute(SESSION_QUERY, (session_id, subject)).fetchone()
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    if not row or row[7] <= row[8]:
        raise HTTPException(401, "expired")
    uid, name, email, verified, banned, role, active, deadline, now = row
    if banned or active is False:
        raise HTTPException(403, "disabled")
    if not verified:
        raise HTTPException(403, "unverified")
    return {"id": str(uid), "email": email, "name": name or email.split("@")[0],
            "role": role if active else None, "expiresAt": deadline, "serverTime": now}


def require_member(member=Depends(current_session)):
    if member["role"] not in ("admin", "lecturer", "student", "handler"):
        raise HTTPException(403, "pending")
    return member


def principal(member=Depends(require_member)):
    if member["role"] != "admin":
        raise HTTPException(403, "forbidden")
    return member


@app.post("/api/session")
def start_session(member=Depends(current_session)):
    if member["role"] is None:
        try:
            with connect() as db:
                invitation = db.execute("""
                    DELETE FROM smvitm.invitations WHERE email=lower(%s)
                    RETURNING role, display_name
                """, (member["email"],)).fetchone()
                if invitation:
                    role, name = invitation
                    db.execute("""
                        INSERT INTO smvitm.members(auth_user_id,approved_email,role,display_name)
                        VALUES (%s,lower(%s),%s,%s)
                    """, (member["id"], member["email"], role, name))
                    db.execute("DELETE FROM smvitm.access_requests WHERE auth_user_id=%s", (member["id"],))
                    return {**member, "role": role, "name": name}
                db.execute("""
                    INSERT INTO smvitm.access_requests AS r (auth_user_id, email)
                    VALUES (%s,lower(%s))
                    ON CONFLICT (auth_user_id) DO UPDATE SET email=excluded.email, requested_at=now()
                    WHERE r.email <> excluded.email
                """, (member["id"], member["email"]))
        except psycopg.Error:
            raise HTTPException(503, "database_unavailable") from None
        raise HTTPException(403, "pending")
    return member


@app.get("/api/access-requests", dependencies=[Depends(principal)])
def requests():
    try:
        with connect() as db:
            rows = db.execute("""
                SELECT r.auth_user_id, u.name, r.email FROM smvitm.access_requests r
                JOIN neon_auth."user" u ON r.auth_user_id=u.id AND r.email=lower(u.email)
                LEFT JOIN smvitm.members m ON m.auth_user_id=u.id AND m.approved_email=r.email
                WHERE m.auth_user_id IS NULL AND u."emailVerified" AND NOT coalesce(u.banned,false)
                  AND NOT EXISTS (SELECT 1 FROM smvitm.role_requests q WHERE q.email=r.email)
                ORDER BY r.requested_at
            """).fetchall()
            pending = db.execute("""
                SELECT id,display_name,email,role,action,submitted_by
                FROM smvitm.role_requests ORDER BY submitted_at
            """).fetchall()
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    proposals = [{"id": str(uid), "name": name, "email": email, "role": role,
                  "action": action, "submittedBy": author}
                 for uid, name, email, role, action, author in pending]
    return proposals + [{"id": str(uid), "name": name, "email": email} for uid, name, email in rows]


class Decision(BaseModel):
    email: str
    role: Literal["student", "lecturer", "handler", "deny"]


@app.post("/api/access-requests/{uid}", dependencies=[Depends(principal)])
def decide(uid: UUID, decision: Decision):
    try:
        with connect() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (decision.email,))
            if db.execute("SELECT 1 FROM smvitm.role_requests WHERE email=%s", (decision.email,)).fetchone():
                raise HTTPException(409, "request_changed")
            updated = db.execute("""
                INSERT INTO smvitm.members AS m(auth_user_id, approved_email, role, active)
                SELECT u.id, r.email, %s, %s FROM smvitm.access_requests r
                JOIN neon_auth."user" u ON u.id=r.auth_user_id AND lower(u.email)=r.email
                WHERE r.auth_user_id=%s AND r.email=%s AND u."emailVerified" AND NOT coalesce(u.banned,false)
                ON CONFLICT (auth_user_id) DO UPDATE SET approved_email=excluded.approved_email,
                    role=excluded.role, active=excluded.active, updated_at=now()
                WHERE m.approved_email <> excluded.approved_email
            """, ("student" if decision.role == "deny" else decision.role,
                  decision.role != "deny", uid, decision.email)).rowcount
            if not updated:
                raise HTTPException(409, "request_changed")
            db.execute("DELETE FROM smvitm.access_requests WHERE auth_user_id=%s", (uid,))
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "request_changed") from None
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    return {"ok": True}


def directory_manager(member=Depends(require_member)):
    if member["role"] not in ("admin", "handler"):
        raise HTTPException(403, "forbidden")
    return member


@app.get("/api/people")
def people(manager=Depends(directory_manager)):
    try:
        with connect() as db:
            rows = db.execute("""
                SELECT m.approved_email, coalesce(m.display_name,u.name), m.role,
                       CASE WHEN q.id IS NULL THEN 'Active' ELSE 'Removal pending' END
                FROM smvitm.members m JOIN neon_auth."user" u ON u.id=m.auth_user_id
                LEFT JOIN smvitm.role_requests q ON q.email=m.approved_email
                WHERE m.active AND m.role <> 'admin' AND (%s OR m.role <> 'handler')
                UNION ALL
                SELECT i.email, i.display_name, i.role,
                       CASE WHEN q.id IS NULL THEN 'Invited' ELSE 'Removal pending' END
                FROM smvitm.invitations i LEFT JOIN smvitm.role_requests q ON q.email=i.email
                WHERE %s OR i.role <> 'handler'
                UNION ALL
                SELECT email, display_name, role, 'Approval pending' FROM smvitm.role_requests WHERE action='add'
                ORDER BY 2,1
            """, (manager["role"] == "admin",)*2).fetchall()
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    return [{"email": email, "name": name, "role": role, "status": status}
            for email, name, role, status in rows]


class Person(BaseModel):
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    role: Literal["student", "lecturer", "handler"]
    name: str = Field(min_length=1, max_length=100)
    action: Literal["add", "remove", "promote"]


@app.post("/api/people")
def change_person(person: Person, manager=Depends(directory_manager)):
    return process_change(person, manager)


class Review(BaseModel):
    approve: bool


@app.post("/api/role-requests/{uid}")
def review_change(uid: UUID, decision: Review, manager=Depends(principal)):
    try:
        with connect() as db:
            if not decision.approve:
                if not db.execute("DELETE FROM smvitm.role_requests WHERE id=%s", (uid,)).rowcount:
                    raise HTTPException(409, "request_changed")
                return {"ok": True}
            row = db.execute("SELECT email,display_name,role,action FROM smvitm.role_requests WHERE id=%s", (uid,)).fetchone()
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    if not row:
        raise HTTPException(409, "request_changed")
    person = Person(email=row[0], name=row[1], role=row[2], action=row[3])
    return process_change(person, manager, uid)


def process_change(person, manager, request_id=None):
    email = person.email.lower()
    name = person.name.strip()
    if not name:
        raise HTTPException(422, "invalid_name")
    if manager["role"] != "admin" and (person.role == "handler" or person.action == "promote"):
        raise HTTPException(403, "forbidden")
    try:
        with connect() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (email,))
            if request_id:
                if not db.execute("DELETE FROM smvitm.role_requests WHERE id=%s AND email=%s",
                                  (request_id, email)).rowcount:
                    raise HTTPException(409, "request_changed")
            elif db.execute("SELECT 1 FROM smvitm.role_requests WHERE email=%s", (email,)).fetchone():
                raise HTTPException(409, "already_pending")
            existing = db.execute("""
                SELECT role, active FROM smvitm.members WHERE approved_email=%s FOR UPDATE
            """, (email,)).fetchone()
            invite = db.execute("""
                SELECT role FROM smvitm.invitations WHERE email=%s FOR UPDATE
            """, (email,)).fetchone()
            old = existing[0] if existing else invite[0] if invite else None
            if old == "admin" or (old == "handler" and manager["role"] != "admin"):
                raise HTTPException(403, "forbidden")
            if manager["role"] == "handler":
                if person.action == "add" and (invite or (existing and existing[1])):
                    raise HTTPException(409, "already_added")
                if person.action == "remove":
                    if old != person.role or (existing and not existing[1]):
                        raise HTTPException(409, "directory_changed")
                    name = db.execute("""
                        SELECT coalesce(m.display_name,u.name) FROM smvitm.members m
                        JOIN neon_auth."user" u ON u.id=m.auth_user_id WHERE approved_email=%s
                        UNION ALL SELECT display_name FROM smvitm.invitations WHERE email=%s
                    """, (email, email)).fetchone()[0]
                db.execute("""
                    INSERT INTO smvitm.role_requests(email, display_name, role, action, submitted_by)
                    VALUES (%s,%s,%s,%s,%s)
                """, (email, name, person.role, person.action, manager["email"]))
                return {"pending": True}
            if person.action != "add":
                if old != person.role or (existing and not existing[1]):
                    raise HTTPException(409, "directory_changed")
                if person.action == "promote":
                    if existing:
                        db.execute("UPDATE smvitm.members SET role='handler',updated_at=now() WHERE approved_email=%s", (email,))
                    else:
                        db.execute("UPDATE smvitm.invitations SET role='handler' WHERE email=%s", (email,))
                elif existing:
                    db.execute("UPDATE smvitm.members SET active=false,updated_at=now() WHERE approved_email=%s", (email,))
                else:
                    db.execute("DELETE FROM smvitm.invitations WHERE email=%s", (email,))
                return {"ok": True}
            if invite or (existing and existing[1]):
                raise HTTPException(409, "already_added")
            if existing:
                db.execute("""
                    UPDATE smvitm.members SET active=true, display_name=%s, role=%s, updated_at=now()
                    WHERE approved_email=%s
                """, (name, person.role, email))
            else:
                added = db.execute("""
                    INSERT INTO smvitm.members(auth_user_id, approved_email, role, display_name)
                    SELECT id, lower(email), %s, %s FROM neon_auth."user"
                    WHERE lower(email)=%s AND "emailVerified" AND NOT coalesce(banned,false)
                """, (person.role, name, email)).rowcount
                if not added:
                    db.execute("INSERT INTO smvitm.invitations VALUES (%s,%s,%s)", (email, name, person.role))
            db.execute("DELETE FROM smvitm.access_requests WHERE email=%s", (email,))
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "already_added") from None
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    return {"ok": True}


class PrincipalDetails(BaseModel):
    mobile: str = Field(pattern=r"^(?:[+]?[0-9]{7,15})?$")
    principalId: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_/-]{1,39}$")


@app.get("/api/principal-profile")
def principal_profile(member=Depends(principal)):
    try:
        with connect() as db:
            row = db.execute("""
                SELECT mobile, principal_id FROM smvitm.members
                WHERE auth_user_id=%s AND active AND role='admin'
            """, (member["id"],)).fetchone()
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    if not row:
        raise HTTPException(403, "forbidden")
    return {"name": member["name"], "email": member["email"], "mobile": row[0] or "",
            "principalId": row[1] or "PRN-" + UUID(member["id"]).hex[:12].upper()}


@app.post("/api/principal-profile")
def update_principal(details: PrincipalDetails, member=Depends(principal)):
    try:
        with connect() as db:
            changed = db.execute("""
                UPDATE smvitm.members SET mobile=%s, principal_id=%s, updated_at=now()
                WHERE auth_user_id=%s AND active AND role='admin'
            """, (details.mobile, details.principalId.upper(), member["id"])).rowcount
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "principal_id_taken") from None
    except psycopg.Error:
        raise HTTPException(503, "database_unavailable") from None
    if not changed:
        raise HTTPException(403, "forbidden")
    return {"ok": True}


@app.get("/api/me")
def me(member=Depends(require_member)):
    return member


app.dependency_overrides[academic.actor] = require_member
app.include_router(academic.router)

dist = ROOT.parent / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
