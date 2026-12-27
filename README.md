# SMVITM attendance portal

React, TypeScript, FastAPI and Neon PostgreSQL. Academic data is shared across approved accounts. Old browser demo records are ignored. Lecturer self-attendance remains disabled.

## Repository layout

- `frontend/` contains React, Vite, TypeScript, npm dependencies, static assets and UI previews. Its optional `.env` is for public settings only.
- `backend/` contains FastAPI, database setup, authentication, Python tests and the private `.env`.
- The root `package.json` forwards commands to the frontend. Run `npm run setup` from the root to install its locked dependencies. Run `npm --prefix frontend install <package>` to add a frontend dependency.

## Local setup

Use Node.js 22.12+ and Python 3.11+ from the project root. On a fresh checkout, copy `backend/.env.example` to `backend/.env` without overwriting existing settings. Set `DATABASE_URL` and `NEON_AUTH_URL` for the same Neon branch and database with Neon Auth enabled. Use a TLS connection. Never expose the database URL through Vite. The browser receives only the public Auth endpoint via `/api/auth/config`.

```powershell
npm run setup
python -m venv backend/.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\backend\.venv\Scripts\python.exe -m backend.manage init
npm run dev
```

For subsequent launches, use `npm run dev`. Open http://localhost:5173 and keep the terminal running. The development command starts FastAPI on loopback port 8000 and proxies /api through Vite. Restart after backend edits. For a production build use `npm run build` then start `python -m uvicorn backend.main:app --no-access-log` in the activated virtual environment to serve frontend/dist and the API together. Configure [Neon email verification](https://neon.com/docs/auth/guides/email-verification), [Google OAuth](https://neon.com/docs/auth/guides/setup-oauth), HTTPS and trusted origins for deployment. Use your own Google OAuth credentials in Neon for production.

Principal mobile numbers and IDs are stored in Neon. After pulling changes, run the setup command for database updates (`python -m backend.manage init` with the virtual environment active).

## College access

1. Register with email and password, verify the email and sign in, or use **Continue with Google**. When a new verified user signs in, the app adds a single request to the Principal's list. Verify the email against college records before granting access.
2. For the first Principal only, a trusted operator with database access runs the following from the project root in a second PowerShell terminal, replacing the placeholder with that Principal's verified email.

```powershell
.\backend\.venv\Scripts\python.exe -m backend.manage approve "principal@example.edu" principal
```

3. On the waiting screen, select **Check approval** or wait up to 30 seconds. The Principal can now open **Overview → College access requests**, select Student, Lecturer or Database Handler, and approve or deny each account. **People** lists real Neon memberships and invitations. A Principal can add a Database Handler or promote an existing member. Handlers can request additions and removals for students and lecturers. Only the Principal can approve or reject them under Overview. Pending requests leave existing access unchanged. An approved addition preapproves the matching verified login without sending an email. Removal cancels an invitation or disables college access while preserving the Neon account.
4. Approved users go directly to their own dashboard on subsequent sign-ins. FastAPI checks the signed Neon identity, session, verified email and active membership. Each session expires at the earlier of Neon's expiry or 24 hours from its creation, including across refreshes. Changing the registered email requires new approval. The approval survives logout.
5. A trusted operator can disable access with `python -m backend.manage disable "user@example.edu"` in the activated environment. Use `approve` with the appropriate role to restore or change access. Only operators with database access can assign the Principal role.

Neon Auth manages passwords and Google identities. The app keeps membership decisions in `smvitm.members` and first-time requests in `smvitm.access_requests`.

## Checks

```powershell
npm test
.\backend\.venv\Scripts\python.exe -m unittest backend.test_auth backend.test_academic
npm run build
```

## Academic setup

Run the database initialization above on the intended Neon branch before starting the upgraded app. The academic tables reference approved memberships. Use the same private FACE_TEMPLATE_KEY on every backend instance. Generate a fresh key once using the activated Python environment, then save the output privately in backend/.env or the deployment secret manager.

    python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

Never commit the key. Keep a protected backup separate from the database. Changing or losing it makes existing templates unreadable. Matching and registration fail closed if the key is unavailable. Manual attendance works independently.

1. Approve verified student and lecturer accounts. Members can fill out their profiles. Names and academic codes are self-reported, so check them against college records.
2. In the Principal timetable, open Manage classes and student enrollment. Choose a subject, room, lecturer, days, time and enrolled students. Archive and recreate a class to change the roster. Old attendance is preserved.
3. Lecturers open Take attendance and select their class. Manual and camera marks use the scheduled weekday in India and allow one record per student and class per day. The server does not enforce the exact time of day. Unmarked students are not automatically absent. The Principal can correct existing marks with a reason.
4. The assigned alternate accepts or declines leave coverage before Principal approval. Approved coverage transfers attendance rights for the relevant dates. Dashboards, notifications, reports and exports use server records. Open pages refresh about every 20 seconds.
5. For integration tests set SMVITM_TEST_DB only to an empty disposable PostgreSQL database. Tests create fictional identities, apply the schema twice and leave test records in that database.

## Supervised student face attendance

Use HTTPS or localhost and choose a camera recognized by the browser. External cameras require a capture device or virtual camera. Direct RTSP ingestion is unsupported. Use only consenting participants. Offer manual attendance without face enrollment.

The lecturer confirms consent and captures three samples. Browser detection sends numerical descriptors to FastAPI for matching. No photos or video are stored. Enrollment encrypts the samples with Fernet and records the enrolling lecturer, consent time and expiry. Matching uses the selected roster, requires three consistent matches and rejects ambiguous results. A match records attendance and notifies the student. Students can delete their template from Profile. Templates expire after 180 days. Schedule the following operator command daily to remove expired ciphertext even when no one enrolls or signs in.

    python -m backend.manage purge-expired-faces

Expiry disables matching immediately. Review backup retention separately. This implementation trusts the lecturer and browser for capture and consent. It cannot detect replayed descriptors or photos. Validate accuracy, identity checks, retention and consent procedures before using real student data.

## Project structure

```text
backend/
  main.py        Session checks and Principal decisions
  manage.py      Database setup and role administration
  schema.sql     Membership, academic and face template tables
  academic.py    Academic APIs, authorization, matching and notifications
frontend/src/
  auth.ts           Neon Auth client and API calls
  useAccess.ts      Session checks and sign-out
  AccessRequests.tsx  Principal access decisions
  App.tsx           Application shell, session, navigation, theme
  Login.tsx         Email registration, verification and Google sign-in
  Dashboard.tsx     Role-specific overview
  Views.tsx         Attendance, timetable, profile, notifications, reports, people
  Requests.tsx      Leave and alternate/approval workflow
  AttendanceScanner.tsx  Laptop camera, enrollment, scanning, roster, session events
  camera.ts         Camera resource ownership and late-permission cleanup
  faceEngine.ts     Lazy local model loading and detection
  faceMatching.ts   Conservative matching and stable-match rules
  scanner.test.ts   Matching, access, and camera lifecycle tests
  scanner.css       Reference-inspired scanner panels and animation
  domain.ts         Data types, demo seed, schedule and workflow rules, CSV utility
  domain.test.ts    Meaningful permission and workflow tests
  storage.ts        Browser preferences and legacy fixture migration
  context.ts       Shared frontend data and navigation
  components.tsx   Reusable brand, panel, badges, dialogs, empty states
  styles.css       Themes, responsive layout, motion, print styling
```

## Principal workspace update

- Student attendance has search, filters and CSV exports. Lecturer attendance displays a coming-soon notice.
- The Principal overview uses charcoal or light panels, blue charts, a dotted background, and a 7/30-day period selector. The global theme switch works across the complete workspace.
- Design reference: https://cdn.dribbble.com/userupload/42573064/file/original-36817b0fc2ad107fab625143dde6049b.png

## Login and lecturer design update

The login screen uses orange accents, a workspace illustration, email forms and Google sign-in. The lecturer workspace uses rounded panels, a campus scene, quick actions, and a date/category-filtered daily agenda. Both include light/dark colors and reduced-motion support.

Design references:

- Login: https://cdn.dribbble.com/userupload/46975798/file/845086fd3d4b5257d45b2148e31c8ac0.png
- Lecturer: https://cdn.dribbble.com/userupload/42580160/file/original-67f62c8e57c19ec9c0a65fcdadbcb0ab.png

The login emblem uses CSS 3D layers, floating motion, orbiting rings, and an animated header logo. Use the Pause animations control beside the theme toggle to pause motion; reduced-motion preferences are respected automatically.

## Institution branding

The supplied SMVITM PNG is stored in `frontend/public/smvitm-logo.png` and used for the shared login/sidebar brand, animated login emblem, preview card, footer, institution badge, and browser icon. Display names and exported filenames use SMVITM.

## Private configuration

Keep real settings in ignored files. Commit only empty examples. Each developer should use a separate development database connection when available.

- Copy `backend/.env.example` to `backend/.env` once. Set `DATABASE_URL` to the Neon PostgreSQL connection string there. The backend loads it relative to its own directory.
- For Render, set private variables in the web service's environment settings. Keep them out of Git, Docker images, build arguments, and browser code.
- The optional `frontend/.env.local` is for public URLs only. Vite allows `VITE_API_URL`. Never prefix a secret with `VITE_`.
- Keep credentials out of `frontend/public/`, screenshots, logs, source files, and Git commits. Run `git check-ignore -v backend/.env` and check `git status --short` before pushing. Never force-add an ignored secret.
- If a database password is ever shared or committed, replace it in Neon and update your local and hosted settings.
