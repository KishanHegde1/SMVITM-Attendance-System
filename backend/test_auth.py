"""Offline tests. No network requests or personal accounts."""
import os
import time
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from fastapi.testclient import TestClient

with patch.dict(os.environ, DATABASE_URL="postgresql://example.invalid/test",
                NEON_AUTH_URL="https://test.invalid/db/auth"):
    from . import main


class AccessTest(unittest.TestCase):
    def setUp(self):
        self.api = TestClient(main.app)
        self.uid = uuid4()
        self.sid = uuid4()
        key = Ed25519PrivateKey.generate()
        now = int(time.time())
        token = jwt.encode({"sub": str(self.uid), "iat": now, "exp": now + 300,
                            "iss": main.ORIGIN, "aud": main.ORIGIN}, key, algorithm="EdDSA")
        self.headers = {"Authorization": "Bearer " + token, "X-Session-Id": str(self.sid)}
        self.enterContext(patch.object(main.keys, "get_signing_key_from_jwt",
                                       return_value=SimpleNamespace(key=key.public_key())))
        self.db = self.enterContext(patch.object(main, "connect")).return_value.__enter__.return_value
        self.now = datetime.now(timezone.utc)
        self.identity()

    def identity(self, role=None, active=None, verified=True, remaining=3600):
        self.db.execute.return_value.fetchone.return_value = (
            self.uid, "Test", "user@example.test", verified, False, role, active,
            self.now + timedelta(seconds=remaining), self.now,"DS" if role else None,bool(role),False)

    def start(self):
        return self.api.post("/api/session", headers=self.headers)

    def test_signed_out(self):
        self.assertEqual(self.api.get("/api/me").status_code, 401)
        self.db.execute.assert_not_called()

    def test_unverified(self):
        self.identity(verified=False)
        self.assertEqual(self.start().json()["detail"], "unverified")
        self.assertEqual(self.db.execute.call_count, 1)

    def test_first_visit_then_approval(self):
        row = self.db.execute.return_value.fetchone.return_value
        self.db.execute.return_value.fetchone.side_effect = [row, None,None]
        response = self.start()
        self.db.execute.return_value.fetchone.side_effect = None
        self.assertEqual(response.json()["state"], "profile")
        self.assertNotIn("INSERT INTO smvitm.access_requests",str(self.db.execute.call_args_list))
        self.assertEqual(self.api.get("/api/me", headers=self.headers).status_code, 403)
        self.identity("student", True)
        self.db.execute.reset_mock()
        for _ in range(2):
            self.assertEqual(self.start().json()["role"], "student")
        self.assertEqual(self.db.execute.call_count, 2)
        self.assertEqual(self.db.execute.call_args.args[1], (self.sid, self.uid))

    def test_profile_required_before_access(self):
        self.identity("student",True)
        row=self.db.execute.return_value.fetchone.return_value
        self.db.execute.return_value.fetchone.return_value=(*row[:9],None,False,False)
        self.assertEqual(self.api.get("/api/me",headers=self.headers).status_code,403)
        self.assertEqual(self.api.post("/api/apply",json={"role":"student"},headers=self.headers).status_code,422)

    def test_hod_queue_requires_assignment(self):
        self.identity("lecturer",True)
        row=self.db.execute.return_value.fetchone.return_value
        self.db.execute.return_value.fetchone.side_effect=[row,None]
        with patch.object(main.academic,"connect",main.connect):
            self.assertEqual(self.api.get("/api/hod/requests",headers=self.headers).status_code,403)

    def test_department_without_hod_accepts_profiles(self):
        member=dict(id=str(self.uid),role=None,email="user@example.test",name="Test")
        self.db.execute.return_value.fetchone.return_value=None
        self.db.execute.return_value.fetchall.return_value=[("AI & DS",),("CIVIL",)]
        self.assertEqual(main.onboarding(self.db,member)["departments"],["AI & DS","CIVIL"])
        with patch.object(main.academic,"transaction_context") as ctx:
            db=ctx.return_value.__enter__.return_value
            for sem in "12345678":
                db.execute.return_value.fetchone.side_effect=[{"hod":None},None,None,None]
                data=main.Application(role="student",name="Test",code="ST01",semester=sem,
                                      department="CIVIL",section="A",phone="",designation="")
                main.apply(data,member)
                self.assertIn("INSERT INTO access_requests",db.execute.call_args.args[0])
            for sem in ("0","9",""):
                with self.assertRaises(main.HTTPException):
                    main.apply(data.model_copy(update={"semester":sem}),member)

    def test_disabled(self):
        self.identity("student", False)
        self.assertEqual(self.start().json()["detail"], "disabled")

    def test_deadline_is_exclusive(self):
        self.identity("lecturer", True, remaining=0)
        self.assertEqual(self.start().status_code, 401)
        self.assertIn('s."createdAt" + interval \'24 hours\'', main.SESSION_QUERY)

    def test_principal_cannot_approve_login(self):
        self.identity("admin",True)
        route="/api/hod/requests/"+str(uuid4())
        with patch.object(main.academic,"connect",main.connect):
            self.assertEqual(self.api.post(route,json={"approve":True,"version":self.now.isoformat()},headers=self.headers).status_code,403)

    def test_principal_profile(self):
        path = "/api/principal-profile"
        values = {"mobile": "9876543210", "principalId": "PRN-24"}
        self.identity("student", True)
        self.assertEqual(self.api.post(path, json=values, headers=self.headers).status_code, 403)
        self.identity("admin", True)
        row = self.db.execute.return_value.fetchone.return_value
        self.db.execute.return_value.fetchone.side_effect = [row, (None, None), row, row, ("9876543210", "PRN-24")]
        profile = self.api.get(path, headers=self.headers).json()
        self.assertTrue(profile["principalId"].startswith("PRN-"))
        self.assertEqual(profile["email"], "user@example.test")
        self.assertEqual(profile["name"], "Test")
        self.db.execute.return_value.rowcount = 1
        self.assertEqual(self.api.post(path, json=values, headers=self.headers).status_code, 200)
        self.assertEqual(self.api.get(path, headers=self.headers).json()["mobile"], values["mobile"])

    def test_directory_roles(self):
        data = {"name": "Example", "email": "new@example.test", "role": "handler", "action": "add"}
        for role in ("student", "lecturer"):
            self.identity(role, True)
            self.assertEqual(self.api.get("/api/people", headers=self.headers).status_code, 403)
        self.identity("handler", True)
        self.assertEqual(self.api.get("/api/people", headers=self.headers).status_code, 200)
        self.assertEqual(self.api.post("/api/people", json=data, headers=self.headers).status_code, 403)
        data.update(role="student", action="promote")
        self.assertEqual(self.api.post("/api/people", json=data, headers=self.headers).status_code, 403)

    def test_invitation_routes_verified_user(self):
        row = self.db.execute.return_value.fetchone.return_value
        for role in ("handler", "student", "lecturer"):
            self.db.execute.return_value.fetchone.side_effect = [row, (role, "Directory name"),None]
            response = self.start()
            self.assertEqual(response.json()["role" if role=="handler" else "assignedRole"], role)
            self.assertEqual(response.json()["name"], "Directory name")

    def test_handler_cannot_decide_requests(self):
        self.identity("handler", True)
        route = "/api/role-requests/" + str(uuid4())
        for approval in (True, False):
            self.assertEqual(self.api.post(route, json={"approve": approval}, headers=self.headers).status_code, 403)
