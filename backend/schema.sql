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

CREATE TABLE IF NOT EXISTS smvitm.profiles (
    member uuid PRIMARY KEY REFERENCES smvitm.members ON DELETE CASCADE,
    data jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS profile_code ON smvitm.profiles (upper(data->>'code'))
    WHERE data->>'code' <> '';
CREATE TABLE IF NOT EXISTS smvitm.classes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty uuid NOT NULL REFERENCES smvitm.members,
    subject text NOT NULL, code text NOT NULL, room text NOT NULL,
    kind text NOT NULL CHECK(kind IN ('Lecture','Laboratory')),
    days integer[] NOT NULL, starts time NOT NULL, ends time NOT NULL CHECK(ends>starts),
    active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS smvitm.enrollments (
    class_id uuid REFERENCES smvitm.classes ON DELETE CASCADE,
    student uuid REFERENCES smvitm.members ON DELETE CASCADE,
    PRIMARY KEY(class_id,student)
);
CREATE TABLE IF NOT EXISTS smvitm.student_face_templates (
    student uuid PRIMARY KEY REFERENCES smvitm.members ON DELETE CASCADE,
    encrypted_samples bytea NOT NULL,
    enrolled_by uuid NOT NULL REFERENCES smvitm.members,
    consent_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL DEFAULT now()+interval '180 days'
);
CREATE TABLE IF NOT EXISTS smvitm.student_attendance (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student uuid NOT NULL REFERENCES smvitm.members,
    class_id uuid NOT NULL REFERENCES smvitm.classes,
    marked_by uuid NOT NULL REFERENCES smvitm.members,
    day date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kolkata')::date,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    status text NOT NULL CHECK(status IN ('Present','Absent','Late','On duty','Review pending')),
    method text NOT NULL CHECK(method IN ('face','manual')),
    UNIQUE(student,class_id,day)
);
-- General attendance has no class and is unique per student per IST day.
ALTER TABLE smvitm.student_attendance ALTER COLUMN class_id DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS general_attendance_daily
    ON smvitm.student_attendance(student, day) WHERE class_id IS NULL;
CREATE TABLE IF NOT EXISTS smvitm.leave_requests (
    id uuid PRIMARY KEY, requester uuid NOT NULL REFERENCES smvitm.members,
    alternate uuid NOT NULL REFERENCES smvitm.members CHECK(alternate<>requester),
    data jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smvitm.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), recipient uuid REFERENCES smvitm.members ON DELETE CASCADE,
    title text NOT NULL, detail text NOT NULL, page text NOT NULL,
    seen boolean DEFAULT false, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smvitm.academic_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid NOT NULL,
    action text NOT NULL, detail text NOT NULL, created_at timestamptz DEFAULT now()
);
REVOKE ALL ON smvitm.profiles, smvitm.classes, smvitm.enrollments,
    smvitm.student_face_templates, smvitm.student_attendance, smvitm.leave_requests,
    smvitm.notifications, smvitm.academic_audit FROM PUBLIC;

-- Department access and onboarding
DO $migration$
BEGIN
IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='smvitm'
    AND table_name='members' AND column_name='department') THEN
ALTER TABLE smvitm.members ADD COLUMN department text;

-- Preserve previously registered members with a saved department and identifier.
UPDATE smvitm.members m SET department=upper(trim(p.data->>'department'))
FROM smvitm.profiles p WHERE m.auth_user_id=p.member AND m.department IS NULL
AND m.role IN ('lecturer','student') AND trim(p.data->>'department')<>''
AND trim(p.data->>'code')<>'';
END IF;
END $migration$;
ALTER TABLE smvitm.access_requests ADD COLUMN IF NOT EXISTS application jsonb;
CREATE TABLE IF NOT EXISTS smvitm.departments (
    name text PRIMARY KEY CHECK(name=upper(trim(name)) AND name<>''),
    hod uuid UNIQUE REFERENCES smvitm.members(auth_user_id) ON DELETE SET NULL
);
REVOKE ALL ON smvitm.departments FROM PUBLIC;
INSERT INTO smvitm.departments(name)
SELECT DISTINCT department FROM smvitm.members WHERE department IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO smvitm.departments(name) VALUES
    ('AI & DS'), ('AI & ML'), ('COMPUTER SCIENCE'), ('EC'), ('MECHANICAL'), ('CIVIL')
ON CONFLICT (name) DO NOTHING;
