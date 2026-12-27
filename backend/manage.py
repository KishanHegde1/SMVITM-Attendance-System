"""Local administration by an operator with the college's database access."""
import argparse
from .settings import ROOT, connect


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("init")
    actions.add_parser("purge-expired-faces")
    approve = actions.add_parser("approve")
    approve.add_argument("email")
    approve.add_argument("role", choices=["student", "lecturer", "principal"])
    actions.add_parser("disable").add_argument("email")
    args = parser.parse_args()
    with connect() as db:
        if args.action == "init":
            db.execute((ROOT / "schema.sql").read_text(encoding="utf-8-sig"))
            print("College and academic tables ready.")
            return
        if args.action == "purge-expired-faces":
            result = db.execute("DELETE FROM smvitm.student_face_templates WHERE expires_at<=now()")
            print(f"Deleted {result.rowcount} expired templates.")
            return
        email = args.email.strip().lower()
        if args.action == "disable":
            if not db.execute("UPDATE smvitm.members SET active=false, updated_at=now() WHERE approved_email=%s", (email,)).rowcount:
                raise SystemExit("No matching college membership.")
            print("Access disabled.")
            return
        identity = db.execute(
            'SELECT id FROM neon_auth."user" WHERE lower(email)=%s AND "emailVerified" AND NOT coalesce(banned,false)',
            (email,),
        ).fetchall()
        if len(identity) != 1:
            raise SystemExit("A single verified, active Neon account is required. Have them sign up and verify first.")
        role = "admin" if args.role == "principal" else args.role
        db.execute("""
            INSERT INTO smvitm.members(auth_user_id,approved_email,role)
            VALUES (%s,%s,%s)
            ON CONFLICT (auth_user_id) DO UPDATE SET role=excluded.role,
                approved_email=excluded.approved_email, active=true, updated_at=now()
        """, (identity[0][0], email, role))
        db.execute("DELETE FROM smvitm.access_requests WHERE auth_user_id=%s", (identity[0][0],))
        print("College access granted.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit(f"Unable to update college access ({type(error).__name__}). Check the backend settings.") from None
