# SMVITM attendance portal

React, TypeScript, FastAPI and Neon PostgreSQL. Account authentication and college approvals run online. Attendance, timetables, leave requests, reports, directory entries and student and lecturer profile edits remain sample data in this browser, separated by account and role. Use fictional data for those features. The old demo sign-ins no longer grant access.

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

Neon Auth manages passwords and Google identities. The app keeps membership decisions in `smvitm.members` and first-time requests in `smvitm.access_requests`. Academic features are still local prototypes. Records do not sync between users, so multi-person leave and coverage workflows require a future backend.

## Checks

```powershell
npm test
.\backend\.venv\Scripts\python.exe -m unittest backend.test_auth
npm run build
```

## Included functionality

- Role-specific login, navigation, dashboards, sign-out, and session restoration.
- Top-right profile with personalized welcome, editable name and academic details.
- Student name, USN, department, semester, section, optional phone; staff ID and designation for lecturers/admins.
- Light/dark themes that remember the preference; system theme used initially.
- Mobile layout and navigation, reduced-motion support, keyboard focus styles, accessible form labels, native modal focus trapping, empty/error states.
- Attendance history, search, status filters, CSV export, duplicate-protected lecturer check-in/check-out, and reasoned admin review.
- Recurring demo timetable with date and activity filters, teaching/lab/meeting/Happy Hour/admin duty categories, and approved alternate assignments.
- Leave, on-duty, permission, and official-visit forms; alternate acceptance/decline; admin approval/rejection/return; requester cancellation while pending.
- Date validation, overlapping request prevention, timetable conflicts, approved alternate absences, accepted substitute commitments, and a six-session workload limit.
- In-app notifications and read state, decision audit records, daily/weekly/monthly/semester/annual attendance reports, CSV download, and print-to-PDF via the browser.
- Principal review of verified email requests and one-time role assignment.
- Local persistence with a visible warning when browser storage is unavailable.

## Lecturer camera attendance (PC prototype)

1. Open the site on your PC at `http://localhost:5173` or `http://127.0.0.1:5173` in Chrome or Edge.
2. Sign in as **Lecturer** and choose **Take attendance** from the dashboard, sidebar, or Attendance page. Allow camera access when the browser requests it. Audio is never requested.
3. Select a teaching session and a registered demo student. With the participant's permission, check the consent box and choose **Register face for this session**. Exactly one face must be visible. Three samples are captured.
4. Choose **Start face scan**. A stable match across three checks shows **Student present**, adds one daily demo attendance record, and updates the student's notifications and admin audit trail.
5. Use **Scan next student** to continue. Repeated matches do not duplicate today's record. Unknown, ambiguous, or multiple faces never create attendance records. Existing conflicting attendance requires admin review.
6. **Stop camera** releases the webcam. Switching away from the page, signing out, or hiding the browser tab also stops it. Templates are held only in memory and are discarded when leaving this screen or refreshing. Register again when you return.

The scanner design draws on the dark teal panels, fine connection lines, and motion in the [provided Control AI dashboard reference](https://dribbble.com/shots/27388009-AI-Dashboard-Design-for-Control-AI-Policy-Platform). Both light and dark appearances are supported.

`@vladmandic/face-api` supplies the local browser model. `predev` and `prebuild` copy only detection, landmark, and recognition weights from the installed package into `frontend/public/models` (about 6.8 MB). The engine is lazy-loaded when registering or scanning. No photos, video, or descriptors are uploaded or stored in localStorage. Only the demo attendance event is persisted. The package license is copied beside the models.

This is not a production identity or liveness check. Photos may fool it; lighting and hardware affect results. A lecturer assigns the demo identity during enrollment, which is not verified by an institution. Production use needs enrollment controls, consent/retention policies, evaluated thresholds, backend authorization, and reviewed attendance decisions. CCTV remains a visibly marked planned source.

PC camera use works on localhost. Mobile camera use requires trusted HTTPS.

The UI uses DM Sans and Manrope from Google Fonts with local sans-serif fallbacks; icons and illustrations are rendered locally.

## Project structure

```text
backend/
  main.py        Session checks and Principal decisions
  manage.py      Database setup and role administration
  schema.sql     Membership and approval requests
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
  storage.ts        Browser persistence boundary
  context.ts       Shared frontend data and navigation
  components.tsx   Reusable brand, panel, badges, dialogs, empty states
  styles.css       Themes, responsive layout, motion, print styling
```

## Principal workspace update

- Lecturer and student attendance have separate lists, totals, identity columns, searches, status filters, and CSV exports.
- The Principal overview uses charcoal or light panels, blue charts, a dotted background, and a 7/30-day period selector. The global theme switch works across the complete workspace.
- Design reference: https://cdn.dribbble.com/userupload/42573064/file/original-36817b0fc2ad107fab625143dde6049b.png

## Login and lecturer design update

The login screen uses orange accents, a workspace illustration, email forms and Google sign-in. The lecturer workspace uses rounded panels, a campus scene, attendance ring, quick actions, and a date/category-filtered daily agenda. Both include light/dark colors and reduced-motion support.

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
