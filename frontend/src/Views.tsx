import { ClassEditor } from './academic';
import { collegeRequest, reportWorkbook } from './auth';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Search,
  ShieldCheck,
  UserRound,
  ScanFace,
} from 'lucide-react';
import { Badge, Empty, Modal, Panel, Status } from './components';
import { useCampus } from './context';
import { recordsForRole } from './principalAttendance';
import {
  dateLabel,
  initials,
  makeCsv,
  roleLabels,
  scheduleFor,
  today,
  type Attendance,
  type User,
} from './domain';

export function Heading({
  eyebrow,
  title,
  text,
  children,
}: {
  eyebrow: string;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow muted">{eyebrow}</div>
        <h1>
          {title}
          <span className="heading-dot">.</span>
        </h1>
        <p>{text}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
export function downloadCsv(name: string, rows: unknown[][]) {
  downloadFile(name, new Blob([makeCsv(rows)], { type: 'text/csv;charset=utf-8;' }));
}
function downloadFile(name: string, file: Blob) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AttendanceView() {
  const { store, commit, user, toast, navigate } = useCampus();
  const [filter, setFilter] = useState('All statuses');
  const [search, setSearch] = useState('');
  const [correction, setCorrection] = useState<Attendance | null>(null);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<Attendance['status']>('Present');
  const [showLecturer, setShowLecturer] = useState(false);
  const isPrincipal = user.role === 'admin';
  const all = isPrincipal
    ? recordsForRole(store, 'student')
    : store.attendance.filter((a) => a.userId === user.id);
  const records = all
    .filter(
      (a) =>
        (filter === 'All statuses' || a.status === filter) &&
        `${a.date} ${store.users.find((u) => u.id === a.userId)?.name || ''} ${store.users.find((u) => u.id === a.userId)?.code || ''} ${store.users.find((u) => u.id === a.userId)?.department || ''} ${a.activity}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  if (user.role === 'lecturer')
    return (
      <Heading
        eyebrow="ATTENDANCE"
        title="Lecturer attendance"
        text="Updates are in progress. Lecturer attendance is coming soon."
      >
        <button className="button primary" onClick={() => navigate('scanner')}>
          <ScanFace size={17} /> Take student attendance
        </button>
      </Heading>
    );
  async function saveCorrection(e: FormEvent) {
    e.preventDefault();
    if (!correction || user.role !== 'admin' || reason.trim().length < 10) return;
    if (
      !(await commit('/correct', {
        id: correction.id,
        previous: correction.status,
        status,
        reason,
      }))
    )
      return;
    setCorrection(null);
    toast('Attendance updated. The reason is saved in the audit trail.');
  }
  const exportRows = () => [
    [
      'Name',
      'ID / USN',
      'Role',
      'Department',
      'Date',
      'Recorded at',
      'Method',
      'Activity',
      'Status',
    ],
    ...records.map((a) => [
      store.users.find((u) => u.id === a.userId)?.name,
      store.users.find((u) => u.id === a.userId)?.code,
      roleLabels[store.users.find((u) => u.id === a.userId)?.role || user.role],
      store.users.find((u) => u.id === a.userId)?.department,
      a.date,
      a.status === 'Absent' ? '' : a.time,
      a.method,
      a.activity,
      a.status,
    ]),
  ];
  return (
    <>
      <Heading
        eyebrow="PRESENCE & PROGRESS"
        title="Attendance"
        text={
          user.role === 'admin'
            ? 'Review, search and export student attendance.'
            : 'Every day is part of your story. Here’s your attendance record.'
        }
      >
        <button
          className="button secondary"
          onClick={() =>
            downloadCsv(
              isPrincipal ? 'smvitm-student-attendance.csv' : 'smvitm-attendance.csv',
              exportRows(),
            )
          }
        >
          <ArrowDownToLine size={16} />
          {isPrincipal ? 'Export students' : 'Export CSV'}
        </button>
      </Heading>
      {isPrincipal && (
        <div className="attendance-group-switch" role="group" aria-label="Attendance list">
          {(['student', 'lecturer'] as const).map((role) => (
            <button
              key={role}
              className={role === 'student' ? 'selected' : ''}
              aria-pressed={role === 'student'}
              onClick={() => {
                if (role === 'lecturer') return setShowLecturer(true);
                setSearch('');
                setFilter('All statuses');
              }}
            >
              {role === 'lecturer' ? <BookOpen size={20} /> : <GraduationIcon />}
              <span>
                <b>{role === 'lecturer' ? 'Lecturer attendance' : 'Student attendance'}</b>
                <small>
                  {role === 'lecturer' ? (
                    'Coming soon'
                  ) : (
                    <>
                      {store.users.filter((u) => u.role === 'student' && u.active).length} active
                      students · {all.length} records
                    </>
                  )}
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      )}
      {showLecturer && (
        <Modal title="Lecturer attendance" onClose={() => setShowLecturer(false)}>
          <p className="modal-description">
            Updates are in progress. Lecturer attendance is coming soon.
          </p>
          <button className="button primary" onClick={() => setShowLecturer(false)}>
            Back to student attendance
          </button>
        </Modal>
      )}
      <div className="mini-stats">
        {[
          { label: 'Class records', value: all.length },
          {
            label: 'Present / late',
            value: all.filter((a) => ['Present', 'Late'].includes(a.status)).length,
          },
          { label: 'Absent', value: all.filter((a) => a.status === 'Absent').length },
          {
            label: 'Awaiting review',
            value: all.filter((a) => a.status === 'Review pending').length,
          },
        ].map((s) => (
          <div key={s.label}>
            <span>{s.label}</span>
            <strong>{s.value}</strong>
          </div>
        ))}
      </div>
      <Panel
        title={isPrincipal ? 'Student attendance history' : 'Attendance history'}
        subtitle="All times in India Standard Time"
      >
        <div className="table-toolbar">
          <div className="input-icon">
            <Search size={17} />
            <input
              aria-label="Search attendance"
              placeholder={
                isPrincipal ? 'Search name, USN, date...' : 'Search name, date, or activity…'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter attendance status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {['All statuses', 'Present', 'Late', 'Absent', 'On duty', 'Review pending'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {records.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {isPrincipal && (
                    <>
                      <th>Student</th>
                      <th>USN</th>
                    </>
                  )}
                  <th>Date</th>
                  <th>Recorded at</th>
                  <th>Method</th>
                  <th>Activity</th>
                  <th>Status</th>
                  {user.role === 'admin' && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {records.map((a) => (
                  <tr key={a.id}>
                    {user.role === 'admin' && (
                      <td className="table-name">
                        {store.users.find((u) => u.id === a.userId)?.name || 'Former member'}
                        <small className="table-subtext">
                          {store.users.find((u) => u.id === a.userId)?.department}
                        </small>
                      </td>
                    )}
                    {isPrincipal && (
                      <td>{store.users.find((u) => u.id === a.userId)?.code || '—'}</td>
                    )}
                    <td>{dateLabel(a.date)}</td>
                    <td>{a.status === 'Absent' ? '—' : a.time}</td>
                    <td>{a.method || '—'}</td>
                    <td>{a.activity}</td>
                    <td>
                      <Status value={a.status} />
                    </td>
                    {user.role === 'admin' && (
                      <td>
                        <button
                          className="text-link"
                          onClick={() => {
                            setCorrection(a);
                            setStatus(a.status === 'Review pending' ? 'Present' : a.status);
                            setReason('');
                          }}
                        >
                          Review <Pencil size={13} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No matching records" text="Try a different search or status filter." />
        )}
        <div className="table-footer">{records.length} records</div>
      </Panel>
      {correction && (
        <Modal title="Review attendance" onClose={() => setCorrection(null)}>
          <form onSubmit={saveCorrection}>
            <p className="modal-description">
              {store.users.find((u) => u.id === correction.userId)?.name} ·{' '}
              {dateLabel(correction.date)}
              <br />
              Current status: {correction.status}
            </p>
            <label className="form-field">
              Updated status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Attendance['status'])}
              >
                {['Present', 'Late', 'Absent', 'On duty', 'Review pending'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              Reason for this change
              <textarea
                required
                minLength={10}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain the review or correction (at least 10 characters)."
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setCorrection(null)}
              >
                Cancel
              </button>
              <button className="button primary">Save review</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function ScheduleView() {
  const { store, user } = useCampus();
  const [date, setDate] = useState(today());
  const [kind, setKind] = useState('All activities');
  const move = (amount: number) => {
    const d = new Date(`${date}T12:00:00`);
    d.setDate(d.getDate() + amount);
    setDate(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    );
  };
  const scheduled = scheduleFor(user, date).filter(
    (d) => kind === 'All activities' || d.kind === kind,
  );
  const replacements = store.requests.filter(
    (r) => r.status === 'Approved' && date >= r.start && date <= r.end,
  );
  const incoming =
    user.role === 'lecturer'
      ? replacements
          .filter((r) => r.alternateId === user.id)
          .flatMap((r) => {
            const requester = store.users.find((u) => u.id === r.userId);
            return requester
              ? scheduleFor(requester, date).filter((d) =>
                  ['Lecture', 'Laboratory'].includes(d.kind),
                )
              : [];
          })
      : [];
  const sessions = [
    ...scheduled,
    ...incoming.filter((d) => kind === 'All activities' || d.kind === kind),
  ].sort((a, b) => a.time.localeCompare(b.time));
  return (
    <>
      <Heading
        eyebrow="A LITTLE STRUCTURE, A LOT OF POSSIBILITY"
        title="Your timetable"
        text="Plan your day around classes, labs, and academic responsibilities."
      >
        <button className="button secondary" onClick={() => setDate(today())}>
          <CalendarDays size={16} />
          Today
        </button>
      </Heading>
      {user.role === 'admin' && <ClassEditor />}
      <Panel
        title={dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        subtitle="Recurring timetable"
        action={
          <div className="schedule-controls">
            <button className="icon-button" onClick={() => move(-1)} aria-label="Previous day">
              <ChevronLeft size={18} />
            </button>
            <button className="icon-button" onClick={() => move(1)} aria-label="Next day">
              <ChevronRight size={18} />
            </button>
          </div>
        }
      >
        <div className="table-toolbar">
          <label className="inline-field">
            Choose a date
            <input
              type="date"
              aria-label="Timetable date"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
          </label>
          <select
            aria-label="Filter activity type"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {[
              'All activities',
              'Lecture',
              'Laboratory',
              'Meeting',
              'Happy Hour',
              'Administration',
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {sessions.length ? (
          <div className="schedule-list">
            {sessions.map((d) => {
              const replacement = ['Lecture', 'Laboratory'].includes(d.kind)
                ? replacements.find((r) => r.userId === d.facultyId)
                : undefined;
              const lecturer = store.users.find(
                (u) =>
                  u.id ===
                  (replacement && ['Lecture', 'Laboratory'].includes(d.kind)
                    ? replacement.alternateId
                    : d.facultyId),
              );
              return (
                <div className="schedule-row" key={d.id}>
                  <div className="schedule-time">
                    <b>{d.time}</b>
                    <span>{d.end}</span>
                  </div>
                  <span
                    className={`stat-icon ${d.kind === 'Laboratory' ? 'lilac' : d.kind === 'Happy Hour' ? 'peach' : 'mint'}`}
                  >
                    <BookOpen size={23} />
                  </span>
                  <div className="schedule-details">
                    <span className="small-label">
                      {d.code} · {d.kind}
                    </span>
                    <h3>{d.title}</h3>
                    <p>
                      <MapPin size={14} />
                      {d.room}
                      <span>·</span>
                      {lecturer?.name}
                    </p>
                  </div>
                  <Badge tone={replacement ? 'amber' : 'gray'}>
                    {replacement ? 'Alternate assigned' : 'Scheduled'}
                  </Badge>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty
            title="Space to recharge"
            text="No matching sessions on this day. Try another date or activity type."
          />
        )}
      </Panel>
      <div className="info-note">
        <Clock3 size={18} />
        <p>
          Timetable times are in IST. Approved leave automatically shows the assigned alternate.
          Happy Hour and administrative duties are kept separate from teaching hours.
        </p>
      </div>
    </>
  );
}

type PrincipalInfo = { name: string; email: string; mobile: string; principalId: string };

function PrincipalProfile() {
  const { toast } = useCampus();
  const [profile, setProfile] = useState<PrincipalInfo>();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    collegeRequest('/principal-profile')
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch(() => {
        if (active) setError('Could not load profile.');
      });
    return () => {
      active = false;
    };
  }, [retry]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || busy) return;
    const form = new FormData(event.currentTarget);
    const mobile = String(form.get('mobile')).trim();
    const principalId = String(form.get('principalId')).trim().toUpperCase();
    setBusy(true);
    setError('');
    try {
      await collegeRequest('/principal-profile', { mobile, principalId });
      setProfile({ ...profile, mobile, principalId });
      setEditing(false);
      toast('Profile saved.');
    } catch {
      setError('Could not save. Check that the Principal ID is unique and try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading title="My profile" eyebrow="PRINCIPAL" text={profile?.name || ''} />
      <Panel
        title="Personal information"
        action={
          profile &&
          !editing && (
            <button className="button secondary compact" onClick={() => setEditing(true)}>
              <Pencil size={14} />
              Edit profile
            </button>
          )
        }
      >
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!profile ? (
          error ? (
            <button
              className="button secondary"
              onClick={() => {
                setError('');
                setRetry(retry + 1);
              }}
            >
              Retry
            </button>
          ) : (
            <p role="status">Loading profile...</p>
          )
        ) : (
          <form key={String(editing)} className="profile-form" onSubmit={save}>
            <div className="form-grid">
              <label className="form-field">
                Full name
                <input readOnly value={profile.name} />
              </label>
              <label className="form-field">
                Principal ID
                <input
                  name="principalId"
                  readOnly={!editing}
                  defaultValue={profile.principalId}
                  required
                  pattern="[A-Za-z0-9][A-Za-z0-9_\/\-]{1,39}"
                  title="Use 2 to 40 letters, numbers, hyphens, underscores or slashes"
                  maxLength={40}
                />
              </label>
              <label className="form-field">
                Mobile number
                <input
                  name="mobile"
                  type="tel"
                  autoComplete="tel"
                  readOnly={!editing}
                  defaultValue={profile.mobile}
                  placeholder={editing ? 'Enter mobile number' : 'Not added'}
                  pattern="[+]?[0-9]{7,15}"
                  title="Enter 7 to 15 digits with an optional leading +"
                />
              </label>
              <label className="form-field">
                Email address
                <input type="email" readOnly value={profile.email} />
              </label>
            </div>
            {editing && (
              <div className="form-actions">
                <button
                  className="button secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setEditing(false);
                  }}
                >
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  <Check size={16} />
                  {busy ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            )}
          </form>
        )}
      </Panel>
    </>
  );
}

export function ProfileView() {
  const { user } = useCampus();
  return user.role === 'admin' ? <PrincipalProfile /> : <AcademicProfile />;
}

function AcademicProfile() {
  const { user, store, commit, toast, navigate } = useCampus();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ ...user });
  async function save(e: FormEvent) {
    e.preventDefault();
    if (
      !(await commit('/profile', {
        ...draft,
        code: draft.code.trim().toUpperCase(),
        section: draft.section.trim().toUpperCase(),
      }))
    )
      return;
    setEditing(false);
    toast('Your profile has been updated.');
  }
  const field = (label: string, key: keyof User, required = true, type = 'text') => (
    <label className="form-field">
      {label}
      <input
        type={type}
        required={required}
        minLength={required ? 2 : undefined}
        maxLength={key === 'name' ? 60 : 100}
        value={String(draft[key])}
        disabled={!editing || key === 'department' || key === 'code'}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <>
      {user.role === 'student' && (
        <button className="button secondary" onClick={() => navigate('register-face')}>
          <ScanFace size={17} />
          {store.templates?.includes(user.id) ? 'Manage registered face' : 'Register Face'}
        </button>
      )}
      <Heading
        eyebrow="A SPACE THAT’S YOURS"
        title="My profile"
        text="Your identity, your academic details, and your campus connection."
      />
      <div className="profile-layout">
        <aside className="profile-card">
          <div className="profile-cover" />
          <div className="profile-large-avatar">{initials(user.name)}</div>
          <h2>{user.name}</h2>
          <p>{user.designation || `Semester ${user.semester} · Section ${user.section}`}</p>
          <Badge>{roleLabels[user.role]}</Badge>
          <div className="profile-summary">
            <div>
              <Mail size={16} />
              <span>{user.email}</span>
            </div>
            <div>
              <GraduationIcon />
              <span>{user.department}</span>
            </div>
            <div>
              <MapPin size={16} />
              <span>SMVITM, Bantakal</span>
            </div>
          </div>
          <div className="profile-note">
            <ShieldCheck size={18} />
            <p>Your college assigns access to your verified email.</p>
          </div>
        </aside>
        <div>
          <Panel
            title="Personal information"
            subtitle="Keep your campus profile up to date."
            action={
              !editing && (
                <button
                  className="button secondary compact"
                  onClick={() => {
                    setDraft({ ...user });
                    setEditing(true);
                  }}
                >
                  <Pencil size={14} />
                  Edit profile
                </button>
              )
            }
          >
            <form className="profile-form" onSubmit={save}>
              <div className="form-grid">
                {field('Full name', 'name')}
                {field(
                  user.role === 'student'
                    ? 'USN'
                    : user.role === 'lecturer'
                      ? 'Faculty ID'
                      : 'Principal ID',
                  'code',
                )}
                {field('Department', 'department')}
                {field('Phone number (optional)', 'phone', false, 'tel')}
                <label className="form-field">
                  Email address
                  <input value={user.email} disabled type="email" />
                  <small>Verified by Neon Auth.</small>
                </label>
                <label className="form-field">
                  Account role
                  <input value={roleLabels[user.role]} disabled />
                </label>
                {user.role === 'student' ? (
                  <>
                    <label className="form-field">
                      Semester
                      <select
                        disabled={!editing}
                        required
                        value={draft.semester}
                        onChange={(e) => setDraft({ ...draft, semester: e.target.value })}
                      >
                        <option value="" disabled>
                          Select semester
                        </option>
                        {Array.from({ length: 8 }, (_, i) => (
                          <option key={i} value={i + 1}>
                            Semester {i + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="form-field">
                      Section
                      <input
                        required
                        maxLength={5}
                        disabled={!editing}
                        value={draft.section}
                        onChange={(e) => setDraft({ ...draft, section: e.target.value })}
                      />
                    </label>
                  </>
                ) : (
                  field('Designation', 'designation')
                )}
              </div>
              {editing && (
                <div className="form-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </button>
                  <button className="button primary">
                    <Check size={16} />
                    Save changes
                  </button>
                </div>
              )}
            </form>
          </Panel>
          <div className="info-note">
            <UserRound size={20} />
            <p>
              {user.role === 'student'
                ? 'Your student workspace includes your timetable, attendance history, campus updates, and personal profile.'
                : user.role === 'lecturer'
                  ? 'Your lecturer workspace includes attendance, timetable, leave requests, alternate assignments, and reports.'
                  : 'Your principal workspace includes member management, attendance corrections, leave approvals, reports, and the decision audit trail.'}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
function GraduationIcon() {
  return <BookOpen size={16} />;
}

export function NotificationsView() {
  const { store, user, commit, navigate, toast } = useCampus();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const notices = store.notices.filter((n) => n.userId === user.id && (!onlyUnread || !n.read));
  async function markAll() {
    if (
      !(await commit(
        '/read',
        notices.map((n) => n.id),
      ))
    )
      return;
    toast('All notifications marked as read.');
  }
  return (
    <>
      <Heading
        eyebrow="ALWAYS IN THE LOOP"
        title="Notifications"
        text="Campus updates, attendance reviews, and requests that need your attention."
      >
        <button className="button secondary" onClick={markAll}>
          <Check size={16} />
          Mark all as read
        </button>
      </Heading>
      <Panel
        title="Your inbox"
        action={
          <button
            className={`filter-chip ${onlyUnread ? 'selected' : ''}`}
            onClick={() => setOnlyUnread(!onlyUnread)}
            aria-pressed={onlyUnread}
          >
            Unread only
          </button>
        }
      >
        {notices.length ? (
          <div className="notification-list">
            {notices.map((n) => (
              <button
                key={n.id}
                className={`notification-row ${!n.read ? 'unread' : ''}`}
                onClick={() => {
                  void commit('/read', [n.id]);
                  navigate(n.page);
                }}
              >
                <span className="stat-icon mint">
                  <Bell size={21} />
                </span>
                <div>
                  <h3>
                    {n.title}
                    {!n.read && <span className="green-dot" />}
                  </h3>
                  <p>{n.text}</p>
                  <small>
                    {new Date(n.date).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    IST
                  </small>
                </div>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title="You’re all caught up"
            text="New updates will appear here when there’s something to share."
          />
        )}
      </Panel>
    </>
  );
}

type ReportRow = {
  day: string;
  unmarked: number;
  status: string;
  id: string;
  name: string;
  code: string;
  department: string;
  semester: string;
  section: string;
  total: number;
  attended: number;
  absent: number;
  pending: number;
  rate: number | null;
};
export function ReportsView() {
  const { user, toast } = useCampus();
  const principal = user.role === 'admin';
  const now = today();
  const [start, setStart] = useState(now);
  const [end, setEnd] = useState(now);
  const [period, setPeriod] = useState('Today');
  const [dept, setDept] = useState(principal ? '' : user.department);
  const [semester, setSemester] = useState('');
  const [status, setStatus] = useState('');
  const daily = start === end;
  const [student, setStudent] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [departments, setDepartments] = useState<string[]>([]);
  const [result, setResult] = useState<{ key: string; rows: ReportRow[]; error?: boolean }>();
  const invalid = !start || !end || start > end;
  const department = principal ? dept : user.department;
  const key = JSON.stringify({
    start,
    end,
    department: department || null,
    semester: semester ? Number(semester) : null,
  });
  useEffect(() => {
    if (invalid) return;
    let active = true;
    setResult(undefined);
    collegeRequest('/academic/reports', JSON.parse(key))
      .then((data) => {
        if (active) {
          setDepartments(data.departments);
          setResult({ key, rows: data.rows });
        }
      })
      .catch(() => {
        if (active) setResult({ key, rows: [], error: true });
      });
    return () => {
      active = false;
    };
  }, [key, invalid, revision]);
  const current = !invalid && result?.key === key ? result : undefined;
  const all = current?.rows || [];
  const selected = student ? all.filter((r) => r.id === student) : all;
  const rows = daily && status ? selected.filter((r) => r.status === status) : selected;
  const present = rows.reduce((sum, r) => sum + r.attended, 0);
  const rate = (r: ReportRow) => (r.rate === null ? '' : r.rate + '%');
  const headers = [
    'Date (IST)',
    'Department',
    'Students',
    'Present',
    'Absent',
    'Pending',
    'Not marked',
    'Attendance',
  ];
  const values = (r: ReportRow) => [
    r.day,
    r.department,
    r.total,
    r.attended,
    r.absent,
    r.pending,
    r.unmarked,
    rate(r) || '—',
  ];
  const total = rows.reduce((a, r) => a + r.total, 0);
  const filename =
    'SMVITM-' +
    (department || 'All').replace(/[^A-Za-z0-9]+/g, '-') +
    '-Sem' +
    (semester || 'All') +
    '-' +
    start +
    '-to-' +
    end;
  function range(value: string) {
    setPeriod(value);
    if (value === 'Custom') return;
    setEnd(now);
    const d = new Date(now + 'T00:00:00Z');
    if (value === 'Last 7 days') d.setUTCDate(d.getUTCDate() - 6);
    if (value === 'This month') d.setUTCDate(1);
    if (value === 'This year') d.setUTCMonth(0, 1);
    if (value === 'Current half-year') d.setUTCMonth(d.getUTCMonth() < 6 ? 0 : 6, 1);
    setStart(d.toISOString().slice(0, 10));
  }
  async function excel() {
    setBusy(true);
    try {
      const file = await reportWorkbook({
        ...JSON.parse(key),
        student: student || null,
        status: daily && status ? status : null,
        format: 'xlsx',
      });
      downloadFile(filename + '.xlsx', file);
    } catch {
      toast('Unable to export Excel. Refresh and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Heading
        eyebrow={principal ? 'PRINCIPAL / REPORTS' : 'LECTURER / REPORTS'}
        title={principal ? 'Department attendance' : 'Student attendance reports'}
        text={
          principal
            ? 'Review attendance across departments and semesters.'
            : 'Student records for ' + department + ' only.'
        }
      >
        <button className="button secondary" disabled={!rows.length} onClick={() => window.print()}>
          <FileText size={16} /> Print / PDF
        </button>
        <button
          className="button secondary"
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              filename + '.csv',
              principal
                ? [['Semester', ...headers], ...rows.map((r) => [semester || 'All', ...values(r)])]
                : [
                    [
                      'Name',
                      'USN',
                      'Department',
                      'Semester',
                      'Section',
                      ...(daily ? ['Daily status'] : []),
                      'From (IST)',
                      'To (IST)',
                      'Recorded',
                      'Attended',
                      'Absent',
                      'Pending',
                      'Attendance',
                    ],
                    ...rows.map((r) => [
                      r.name,
                      r.code,
                      r.department,
                      r.semester,
                      r.section,
                      ...(daily ? [r.status] : []),
                      start,
                      end,
                      r.total,
                      r.attended,
                      r.absent,
                      r.pending,
                      r.rate === null ? '' : r.rate + '%',
                    ]),
                  ],
            )
          }
        >
          <ArrowDownToLine size={16} />
          CSV
        </button>
        <button className="button primary" disabled={!rows.length || busy} onClick={excel}>
          <ArrowDownToLine size={16} />
          {busy ? 'Preparing...' : 'Excel (.xlsx)'}
        </button>
      </Heading>
      <section className="report-sheet">
        <Panel
          title={
            (department || 'All departments') +
            ' / ' +
            (semester ? 'Semester ' + semester : 'All semesters')
          }
          subtitle={
            invalid
              ? 'Choose a valid date range'
              : dateLabel(start) + ' to ' + dateLabel(end) + ' · IST'
          }
        >
          <div className="report-filters">
            <label className="form-field">
              Department
              <select
                disabled={!principal}
                value={department}
                onChange={(e) => {
                  setDept(e.target.value);
                  setStudent('');
                }}
              >
                {principal && <option value="">All departments</option>}
                {(principal ? departments : [user.department]).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              Semester
              <select
                value={semester}
                onChange={(e) => {
                  setSemester(e.target.value);
                  setStudent('');
                }}
              >
                <option value="">All semesters</option>
                {Array.from({ length: 8 }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Semester {i + 1}
                  </option>
                ))}
              </select>
            </label>
            {!principal && (
              <label className="form-field">
                Student
                <select value={student} onChange={(e) => setStudent(e.target.value)}>
                  <option value="">All students</option>
                  {all.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.code}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="form-field">
              Period
              <select value={period} onChange={(e) => range(e.target.value)}>
                {[
                  'Today',
                  'Last 7 days',
                  'This month',
                  'Current half-year',
                  'This year',
                  'Custom',
                ].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="form-field">
              From
              <input
                type="date"
                value={start}
                onChange={(e) => {
                  setPeriod('Custom');
                  setStart(e.target.value);
                }}
              />
            </label>
            <label className="form-field">
              To
              <input
                type="date"
                value={end}
                onChange={(e) => {
                  setPeriod('Custom');
                  setEnd(e.target.value);
                }}
              />
            </label>
            <button
              className="button secondary"
              disabled={invalid}
              onClick={() => setRevision((x) => x + 1)}
            >
              Refresh report
            </button>
          </div>
          {!principal && daily && (
            <div className="daily-tabs" aria-label="Daily attendance filters">
              {['', 'Present', 'Absent', 'Pending', 'Not marked'].map((v) => (
                <button
                  key={v}
                  className={'button ' + (status === v ? 'primary' : 'secondary')}
                  aria-pressed={status === v}
                  onClick={() => setStatus(v)}
                >
                  {v || 'All'} (
                  {v ? selected.filter((r) => r.status === v).length : selected.length})
                </button>
              ))}
            </div>
          )}
          <div className="table-footer" role="status">
            {invalid
              ? 'Choose a valid start and end date.'
              : !current
                ? 'Loading attendance...'
                : current.error
                  ? 'Could not load records. Refresh to retry.'
                  : !rows.length
                    ? 'No matching attendance data.'
                    : principal
                      ? daily
                        ? 'Overall attendance: ' +
                          (total ? ((present * 100) / total).toFixed(1) + '%' : '—') +
                          ' · ' +
                          present +
                          ' of ' +
                          total +
                          ' students present'
                        : 'Daily results for dates with attendance records.'
                      : rows.length + ' students · ' + total + ' records'}
          </div>
          {!!rows.length && principal && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.day + r.department}>
                      {values(r).map((v, i) => (
                        <td key={i}>
                          {i === 7 ? <Badge tone={r.total ? 'green' : 'gray'}>{v}</Badge> : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!rows.length && !principal && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      'Student / USN',
                      ...(daily ? ['Daily status'] : []),
                      'Department',
                      'Sem / Section',
                      'Recorded',
                      'Attended',
                      'Absent',
                      'Pending',
                      'Attendance',
                    ].map((v) => (
                      <th key={v}>{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{r.name}</b>
                        <small className="table-subtext">{r.code}</small>
                      </td>
                      {daily && (
                        <td>
                          <Status value={r.status} />
                        </td>
                      )}
                      <td>{r.department || '—'}</td>
                      <td>
                        {r.semester || '—'} / {r.section || '—'}
                      </td>
                      <td>{r.total}</td>
                      <td>{r.attended}</td>
                      <td>{r.absent}</td>
                      <td>{r.pending}</td>
                      <td>
                        <Badge tone={r.rate === null ? 'gray' : 'green'}>
                          {r.rate === null ? '—' : r.rate + '%'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="table-footer">
            {principal
              ? 'Each student counts once per day. Attendance is the number present divided by all active students in the selected group.'
              : 'Daily status counts a student as present if they attended at least once. The rate uses reviewed class and general records.'}{' '}
            Late and on duty count as present. Unmarked students are not automatically absent. The
            roster and semester reflect current profiles.
          </div>
        </Panel>
      </section>
    </>
  );
}
