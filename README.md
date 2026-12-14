# SMVITM — frontend demo

A responsive React + TypeScript frontend for the AI-Assisted Faculty Attendance and Academic Duty Management project. Includes the requested Student, Lecturer, and Admin workspaces. All application code, dependencies, and build output are kept inside `D:\Mini Project`.

## Start the website

Requires Node.js 20.19+ or 22.12+ and npm.

```powershell
cd "D:\Mini Project"
npm install
npm run dev
```

Open the URL printed in the terminal (normally http://localhost:5173). Keep the terminal running. Dependencies are already installed in this copy of the project.

```powershell
npm run build   # TypeScript checks and production build into dist/
npm run preview # Serve the production build
npm test        # Workflow and permission tests
npm run format # Format application source
```

To view on a phone, put the computer and phone on the same Wi-Fi and use the Network URL printed by `npm run dev`. The system firewall must permit the development server on that private network. The layout is responsive web; a separate native Android/iOS app is not included.

## Demo sign-in

Choose the matching role. Its Gmail is filled automatically. No password, Gmail access, email sending, or real Google authentication is involved.

| Role               | Demo Gmail                    | Name         |
| ------------------ | ----------------------------- | ------------ |
| Student            | student.campusflow@gmail.com  | Kishan Hegde |
| Lecturer           | lecturer.campusflow@gmail.com | Sarvesh S R  |
| Alternate lecturer | rekha.campusflow@gmail.com    | Rekha        |
| Principal          | admin.campusflow@gmail.com    | Nagaraj Bhat |

The alternate uses the Lecturer role. The sign-in screen offers a shortcut to that account. The Principal workspace handles campus oversight, separate lecturer and student attendance lists, approvals, and member management. The internal role key remains `admin` for compatibility. These email strings are demo identifiers only; the project does not claim ownership of the mailboxes.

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
- Admin member creation and activation/deactivation. Active demo accounts can sign in with their registered Gmail and matching role.
- Local persistence with a visible warning when browser storage is unavailable.

## Try the complete approval workflow

1. Sign in as **Sarvesh** (Lecturer).
2. Open **Leave & approvals → New request**. Pick an upcoming **Monday**, add a reason, and nominate **Rekha**. Mondays have two teaching sessions that Rekha can cover.
3. Sign out and sign in as **Admin**. The request appears, but **Approve** is disabled before alternate acceptance.
4. Sign in as **Rekha** through the Lecturer role. Open **Alternate assignments**, select the request, and **Accept coverage**.
5. Sign in as **Admin** and approve. Availability is checked again at this step.
6. Open that Monday's timetable to see the substitute, and inspect notifications and Reports & insights for the audit trail.

A Friday request for Sarvesh conflicts with Rekha's 09:00 department meeting and is rejected. A decline returns the request; create a corrected request with different dates or an alternate. Requests are full-day demonstrations, with a maximum of 31 days. Approved requests cannot be cancelled through this demo; a production reversal workflow remains for the backend phase.

## Frontend-only boundaries

Everything is sample data in the current browser's localStorage. Browser-local account switching demonstrates the workflow; it is not production authentication or a security boundary. Data does not sync between devices or different browser profiles. Use fictional data only.

Real Gmail/Google login, server-enforced roles, a Rust API, a database, CCTV recognition, college-network verification, push/email delivery, timetable import/editing, native mobile apps, and server-generated PDF reports are **not connected**. Lecturer check-in is a manual-review demonstration. Student camera attendance is a separate browser-only recognition prototype described below. The 75% attendance target and six-session workload limit are illustrative demo values, not institutional policy.

## Lecturer camera attendance (PC prototype)

1. Open the site on your PC at `http://localhost:5173` or `http://127.0.0.1:5173` in Chrome or Edge.
2. Sign in as **Lecturer** and choose **Take attendance** from the dashboard, sidebar, or Attendance page. Allow camera access when the browser requests it. Audio is never requested.
3. Select a teaching session and a registered demo student. With the participant's permission, check the consent box and choose **Register face for this session**. Exactly one face must be visible. Three samples are captured.
4. Choose **Start face scan**. A stable match across three checks shows **Student present**, adds one daily demo attendance record, and updates the student's notifications and admin audit trail.
5. Use **Scan next student** to continue. Repeated matches do not duplicate today's record. Unknown, ambiguous, or multiple faces never create attendance records. Existing conflicting attendance requires admin review.
6. **Stop camera** releases the webcam. Switching away from the page, signing out, or hiding the browser tab also stops it. Templates are held only in memory and are discarded when leaving this screen or refreshing. Register again when you return.

The scanner design draws on the dark teal panels, fine connection lines, and motion in the [provided Control AI dashboard reference](https://dribbble.com/shots/27388009-AI-Dashboard-Design-for-Control-AI-Policy-Platform). Both light and dark appearances are supported.

`@vladmandic/face-api` supplies the local browser model. `predev` and `prebuild` copy only detection, landmark, and recognition weights from the installed package into `public/models` (about 6.8 MB). The engine is lazy-loaded when registering or scanning. No photos, video, or descriptors are uploaded or stored in localStorage. Only the demo attendance event is persisted. The package license is copied beside the models.

This is not a production identity or liveness check. Photos may fool it; lighting and hardware affect results. A lecturer assigns the demo identity during enrollment, which is not verified by an institution. Production use needs enrollment controls, consent/retention policies, evaluated thresholds, backend authorization, and reviewed attendance decisions. CCTV remains a visibly marked planned source.

PC camera use works on localhost. A phone using the PC's plain HTTP network address can view the UI but cannot normally access its camera: that needs trusted HTTPS. Mobile camera, shared database records, and CCTV integration are deferred to the backend/database phase.

The UI uses DM Sans and Manrope from Google Fonts with local sans-serif fallbacks; icons and illustrations are rendered locally. No user data is sent to a backend.

## Structure and later integration

```text
src/
  App.tsx           Application shell, session, navigation, theme
  Login.tsx         Demo Gmail/role sign-in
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

For the backend phase, replace the local store mutations with API services. Suggested endpoint groups: `/auth/google`, `/me`, `/users`, `/attendance`, `/timetable`, `/requests`, `/notifications`, `/reports`, and `/audit`. The backend must verify Google ID tokens, look up institution-assigned roles, authorize every operation, recheck conflicts transactionally, and persist audit entries. Do not trust frontend role choices or localStorage values. No backend or database has been created in this phase.

To start over, clear only this site's browser data (this removes local demo edits and records). The app recreates its sample dataset on the next load.

## Validation

- Production build: TypeScript compilation and Vite bundling.
- Automated tests: role visibility, schedule scope, alternate acceptance, timetable clashes, inactive/self alternates, leave conflicts, duplicate requests, cancelled approval, reason/date validation, workload date bounds, and CSV safety.
- Browser review: student/lecturer/admin sign-in, editable profiles and persistence, alternate-to-admin workflow, theme switching, and responsive layouts.

## Principal workspace update

- Principal: **Nagaraj Bhat**, using `admin.campusflow@gmail.com`. Alternate lecturer: **Rekha**, using `rekha.campusflow@gmail.com`.
- Lecturer and student attendance have separate lists, totals, identity columns, searches, status filters, and CSV exports.
- The Principal overview uses charcoal or light panels, blue charts, a dotted background, and a 7/30-day period selector. The global theme switch works across the complete workspace.
- Existing browser data receives a one-time demo-account migration; attendance, leave requests, and user-created members are preserved.
- Design reference: https://cdn.dribbble.com/userupload/42573064/file/original-36817b0fc2ad107fab625143dde6049b.png

## Login and lecturer design update

The login screen uses orange accents, a workspace illustration, role selection, and the existing demo Gmail sign-in. The lecturer workspace uses rounded panels, a campus scene, attendance ring, quick actions, and a date/category-filtered daily agenda. Both include light/dark colors and reduced-motion support. Principal demo profiles migrate to Nagaraj Bhat while saved attendance and requests are retained.

Design references:

- Login: https://cdn.dribbble.com/userupload/46975798/file/845086fd3d4b5257d45b2148e31c8ac0.png
- Lecturer: https://cdn.dribbble.com/userupload/42580160/file/original-67f62c8e57c19ec9c0a65fcdadbcb0ab.png

The login emblem uses CSS 3D layers, floating motion, orbiting rings, and an animated header logo. Use the Pause animations control beside the theme toggle to pause motion; reduced-motion preferences are respected automatically.

## Institution branding

The supplied SMVITM PNG is stored in `public/smvitm-logo.png` and used for the shared login/sidebar brand, animated login emblem, preview card, footer, institution badge, and browser icon. Display names and exported filenames use SMVITM. Existing demo Gmail addresses and browser-storage keys are preserved so saved data and sign-ins continue working.
