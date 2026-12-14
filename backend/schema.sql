-- The college controls assignments independently of Neon Auth logins.
CREATE SCHEMA IF NOT EXISTS smvitm;
REVOKE ALL ON SCHEMA smvitm FROM PUBLIC;
CREATE TABLE IF NOT EXISTS smvitm.members (
    auth_user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
    approved_email text NOT NULL UNIQUE,
    role text NOT NULL CHECK (role IN ('student', 'lecturer', 'admin')),
    active boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON smvitm.members FROM PUBLIC;

CREATE TABLE IF NOT EXISTS smvitm.access_requests (
    auth_user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
    email text NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON smvitm.access_requests FROM PUBLIC;

ALTER TABLE smvitm.members ADD COLUMN IF NOT EXISTS mobile text;
ALTER TABLE smvitm.members ADD COLUMN IF NOT EXISTS principal_id text;
CREATE UNIQUE INDEX IF NOT EXISTS unique_principal_id ON smvitm.members (principal_id);

ALTER TABLE smvitm.members ADD COLUMN IF NOT EXISTS display_name text;
ALTER TABLE smvitm.members DROP CONSTRAINT IF EXISTS members_role_check;
ALTER TABLE smvitm.members ADD CONSTRAINT members_role_check
    CHECK (role IN ('student','lecturer','admin','handler'));
CREATE TABLE IF NOT EXISTS smvitm.invitations (
    email text PRIMARY KEY,
    display_name text NOT NULL,
    role text NOT NULL CHECK (role IN ('student','lecturer','handler'))
);
REVOKE ALL ON smvitm.invitations FROM PUBLIC;

CREATE TABLE IF NOT EXISTS smvitm.role_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text UNIQUE NOT NULL,
    display_name text NOT NULL,
    role text NOT NULL CHECK (role IN ('student','lecturer')),
    submitted_by text NOT NULL,
    submitted_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON smvitm.role_requests FROM PUBLIC;

ALTER TABLE smvitm.role_requests ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'add'
    CHECK (action IN ('add','remove'));
