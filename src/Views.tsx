import { useState, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  ScanFace,
} from 'lucide-react';
import { Badge, Empty, Modal, Panel, Status } from './components';
import { useCampus } from './context';
import { recordsForRole, type AttendanceGroup } from './principalAttendance';
import {
  dateLabel,
  initials,
  makeCsv,
  roleLabels,
  scheduleFor,
  timeNow,
  today,
  uid,
  type Attendance,
  type Role,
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
  const url = URL.createObjectURL(new Blob([makeCsv(rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AttendanceView() {
  const { store, setStore, user, toast, navigate } = useCampus();
  const [filter, setFilter] = useState('All statuses');
  const [search, setSearch] = useState('');
  const [correction, setCorrection] = useState<Attendance | null>(null);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<Attendance['status']>('Present');
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [group, setGroup] = useState<AttendanceGroup>('lecturer');
  const isPrincipal = user.role === 'admin';
  const all = isPrincipal
    ? recordsForRole(store, group)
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
  const current = all.find((a) => a.date === today() && a.userId === user.id);
  function checkIn() {
    setStore((s) => {
      if (s.attendance.some((a) => a.userId === user.id && a.date === today())) return s;
      const now = timeNow();
      const duty = scheduleFor(user, today()).find((d) => now >= d.time && now < d.end);
      return {
        ...s,
        attendance: [
          ...s.attendance,
          {
            id: uid(),
            userId: user.id,
            date: today(),
            time: now,
            status: 'Review pending',
            activity: duty?.kind || 'Campus presence',
          },
        ],
        audit: [
          {
            id: uid(),
            actor: user.id,
            action: 'Manual check-in requested',
            detail: `Arrival at ${now}; awaiting principal verification.`,
            date: new Date().toISOString(),
          },
          ...s.audit,
        ],
        notices: [
          ...s.users
            .filter((u) => u.role === 'admin' && u.active)
            .map((u) => ({
              id: uid(),
              userId: u.id,
              title: 'A check-in needs your review',
              text: `${user.name} submitted a manual arrival at ${now}.`,
              date: new Date().toISOString(),
              read: false,
              page: 'attendance' as const,
            })),
          ...s.notices,
        ],
      };
    });
    setCheckinOpen(false);
    toast('Demo check-in submitted for principal review.');
  }
  function checkout() {
    setStore((s) => ({
      ...s,
      attendance: s.attendance.map((a) =>
        a.id === current?.id && !a.checkout ? { ...a, checkout: timeNow() } : a,
      ),
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: 'Check-out recorded',
          detail: `Departure at ${timeNow()}`,
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
    }));
    toast('Your demo check-out is recorded.');
  }
  function saveCorrection(e: FormEvent) {
    e.preventDefault();
    if (!correction || user.role !== 'admin' || reason.trim().length < 10) return;
    setStore((s) => ({
      ...s,
      attendance: s.attendance.map((a) => (a.id === correction.id ? { ...a, status } : a)),
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: 'Attendance reviewed',
          detail: `${correction.id}: ${correction.status} → ${status}. Reason: ${reason.trim()}`,
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
      notices: [
        {
          id: uid(),
          userId: correction.userId,
          title: 'Your attendance was updated',
          text: `${dateLabel(correction.date)}: ${status}. ${reason.trim()}`,
          date: new Date().toISOString(),
          read: false,
          page: 'attendance',
        },
        ...s.notices,
      ],
    }));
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
      'Check in',
      'Check out',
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
      a.status === 'Absent' ? '' : a.checkout,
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
            ? 'Separate records for your lecturers and students. Review, search, and export each list.'
            : 'Every day is part of your story. Here’s your attendance record.'
        }
      >
        {user.role === 'lecturer' && (
          <button className="button primary" onClick={() => navigate('scanner')}>
            <ScanFace size={17} />
            Take attendance
          </button>
        )}
        <button
          className="button secondary"
          onClick={() =>
            downloadCsv(
              isPrincipal ? `smvitm-${group}-attendance.csv` : 'smvitm-attendance.csv',
              exportRows(),
            )
          }
        >
          <ArrowDownToLine size={16} />
          {isPrincipal ? `Export ${group === 'lecturer' ? 'lecturers' : 'students'}` : 'Export CSV'}
        </button>
      </Heading>
      {isPrincipal && (
        <div className="attendance-group-switch" role="group" aria-label="Attendance list">
          {(['lecturer', 'student'] as const).map((role) => (
            <button
              key={role}
              className={group === role ? 'selected' : ''}
              aria-pressed={group === role}
              onClick={() => {
                setGroup(role);
                setSearch('');
                setFilter('All statuses');
              }}
            >
              {role === 'lecturer' ? <BookOpen size={20} /> : <GraduationIcon />}
              <span>
                <b>{role === 'lecturer' ? 'Lecturer attendance' : 'Student attendance'}</b>
                <small>
                  {store.users.filter((u) => u.role === role && u.active).length} active{' '}
                  {role === 'lecturer' ? 'lecturers' : 'students'} ·{' '}
                  {recordsForRole(store, role).length} records
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
      )}
      {user.role === 'lecturer' && (
        <div className="checkin-banner">
          <span className="stat-icon mint">
            <ClipboardCheck size={23} />
          </span>
          <div>
            <h3>
              {current
                ? current.checkout
                  ? 'Your day is complete'
                  : current.status === 'Review pending'
                    ? 'Your arrival is awaiting review'
                    : 'You’re checked in'
                : 'Ready to start your day?'}
            </h3>
            <p>
              {current
                ? `Arrival: ${current.time}${current.checkout ? ` · Departure: ${current.checkout}` : ''} · ${current.status}`
                : 'Submit a demo arrival. The principal can verify it in Attendance.'}
            </p>
          </div>
          {!current ? (
            <button className="button primary" onClick={() => setCheckinOpen(true)}>
              Check in <ArrowRight size={16} />
            </button>
          ) : !current.checkout && current.status !== 'Absent' ? (
            <button className="button secondary" onClick={checkout}>
              Check out
            </button>
          ) : (
            <Badge>Recorded</Badge>
          )}
        </div>
      )}
      <div className="mini-stats">
        {[
          { label: isPrincipal ? 'Daily records' : 'Recorded days', value: all.length },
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
        title={
          isPrincipal
            ? `${group === 'lecturer' ? 'Lecturer' : 'Student'} attendance history`
            : 'Attendance history'
        }
        subtitle="Sample records · All times in India Standard Time"
      >
        <div className="table-toolbar">
          <div className="input-icon">
            <Search size={17} />
            <input
              aria-label="Search attendance"
              placeholder={
                isPrincipal
                  ? `Search name, ${group === 'student' ? 'USN' : 'faculty ID'}, date…`
                  : 'Search name, date, or activity…'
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
                      <th>{group === 'lecturer' ? 'Lecturer' : 'Student'}</th>
                      <th>{group === 'lecturer' ? 'Faculty ID' : 'USN'}</th>
                    </>
                  )}
                  <th>Date</th>
                  <th>Check in</th>
                  <th>Check out</th>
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
                    <td>{a.status === 'Absent' ? '—' : a.checkout || '—'}</td>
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
        <div className="table-footer">
          {records.length} records · Demo data saved in your browser
        </div>
      </Panel>
      {checkinOpen && (
        <Modal title="Record your arrival" onClose={() => setCheckinOpen(false)}>
          <div className="checkin-modal-icon">
            <ClipboardCheck size={35} />
          </div>
          <p className="modal-description">
            This demo records a manual check-in at <b>{timeNow()} IST</b>. It stays pending until an
            principal reviews it. Camera and campus-network verification will be connected later.
          </p>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => setCheckinOpen(false)}>
              Cancel
            </button>
            <button className="button primary" onClick={checkIn}>
              Submit demo check-in
            </button>
          </div>
        </Modal>
      )}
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
      <Panel
        title={dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        subtitle="Recurring demo timetable · AI & Data Science department"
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

export function ProfileView() {
  const { user, setStore, toast } = useCampus();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ ...user });
  function save(e: FormEvent) {
    e.preventDefault();
    setStore((s) => ({
      ...s,
      users: s.users.map((u) =>
        u.id === user.id
          ? {
              ...u,
              name: draft.name.trim(),
              department: draft.department.trim(),
              code: draft.code.trim().toUpperCase(),
              phone: draft.phone.trim(),
              designation: draft.designation.trim(),
              semester: draft.semester,
              section: draft.section.trim().toUpperCase(),
            }
          : u,
      ),
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: 'Profile updated',
          detail: 'Personal profile details updated.',
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
    }));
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
        disabled={!editing}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <>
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
            <p>Your role is assigned to your demo Gmail account.</p>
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
                  Gmail address
                  <input value={user.email} disabled type="email" />
                  <small>Managed by your principal.</small>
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
                        value={draft.semester}
                        onChange={(e) => setDraft({ ...draft, semester: e.target.value })}
                      >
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
  const { store, user, setStore, navigate, toast } = useCampus();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const notices = store.notices.filter((n) => n.userId === user.id && (!onlyUnread || !n.read));
  function markAll() {
    setStore((s) => ({
      ...s,
      notices: s.notices.map((n) => (n.userId === user.id ? { ...n, read: true } : n)),
    }));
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
                  setStore((s) => ({
                    ...s,
                    notices: s.notices.map((item) =>
                      item.id === n.id ? { ...item, read: true } : item,
                    ),
                  }));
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

export function ReportsView() {
  const { store, user, toast } = useCampus();
  const [period, setPeriod] = useState('Monthly');
  const [member, setMember] = useState('all');
  const start = new Date(`${today()}T12:00:00`);
  if (period === 'Weekly') start.setDate(start.getDate() - 6);
  else if (period === 'Monthly') start.setDate(1);
  else if (period === 'Semester') {
    start.setDate(1);
    start.setMonth(start.getMonth() >= 6 ? 6 : 0);
  } else if (period === 'Annual') {
    start.setDate(1);
    start.setMonth(0);
  }
  const startString = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const records = store.attendance.filter(
    (a) =>
      (user.role === 'admin' ? member === 'all' || a.userId === member : a.userId === user.id) &&
      a.date >= startString &&
      a.date <= today(),
  );
  const attendanceUsers = store.users.filter(
    (u) =>
      u.role !== 'admin' &&
      (user.role === 'admin' ? member === 'all' || u.id === member : u.id === user.id),
  );
  const rows = attendanceUsers.map((u) => {
    const data = records.filter((a) => a.userId === u.id);
    const present = data.filter((a) => ['Present', 'Late', 'On duty'].includes(a.status)).length;
    const verified = data.filter((a) => a.status !== 'Review pending').length;
    return {
      user: u,
      total: data.length,
      present,
      absent: data.filter((a) => a.status === 'Absent').length,
      pending: data.filter((a) => a.status === 'Review pending').length,
      rate: verified ? `${Math.round((present / verified) * 1000) / 10}%` : '—',
    };
  });
  const audit = store.audit
    .filter((a) => user.role === 'admin' || a.actor === user.id)
    .slice(0, 20);
  return (
    <>
      <Heading
        eyebrow="THE BIGGER PICTURE"
        title="Reports & insights"
        text="Make your records useful. Filter, review, and take them with you."
      >
        <button className="button secondary" onClick={() => window.print()}>
          <FileText size={16} />
          Print / save PDF
        </button>
        <button
          className="button primary"
          onClick={() => {
            downloadCsv(`smvitm-${period.toLowerCase()}-report.csv`, [
              ['Attendance report', `${startString} to ${today()}`],
              [
                'Name',
                'ID',
                'Recorded',
                'Present or on duty',
                'Absent',
                'Pending',
                'Attendance rate',
              ],
              ...rows.map((r) => [
                r.user.name,
                r.user.code,
                r.total,
                r.present,
                r.absent,
                r.pending,
                r.rate,
              ]),
            ]);
            toast('Report downloaded as CSV.');
          }}
        >
          <ArrowDownToLine size={16} />
          Export report
        </button>
      </Heading>
      <section className="report-sheet">
        <Panel
          title={`${period} attendance report`}
          subtitle={`${dateLabel(startString)} – ${dateLabel(today())} · Sample data`}
        >
          <div className="table-toolbar">
            <select
              aria-label="Report period"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              {['Daily', 'Weekly', 'Monthly', 'Semester', 'Annual'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            {user.role === 'admin' && (
              <select
                aria-label="Report member"
                value={member}
                onChange={(e) => setMember(e.target.value)}
              >
                <option value="all">All members</option>
                {store.users
                  .filter((u) => u.role !== 'admin')
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Recorded</th>
                  <th>Attended</th>
                  <th>Absent</th>
                  <th>Pending</th>
                  <th>Attendance</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.user.id}>
                    <td>
                      <b>{r.user.name}</b>
                      <small className="table-subtext">{r.user.code}</small>
                    </td>
                    <td>{r.total}</td>
                    <td>{r.present}</td>
                    <td>{r.absent}</td>
                    <td>{r.pending}</td>
                    <td>
                      <Badge tone={r.rate === '—' ? 'gray' : 'green'}>{r.rate}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            Pending reviews are excluded from attendance percentages. Demo target: 75%.
          </div>
        </Panel>
      </section>
      <Panel
        title="Activity & audit trail"
        subtitle="Decisions and changes, with the context that matters."
        className="audit-panel"
      >
        {audit.length ? (
          <div className="audit-list">
            {audit.map((a) => (
              <div key={a.id}>
                <span className="audit-dot" />
                <div>
                  <h3>{a.action}</h3>
                  <p>{a.detail}</p>
                  <small>
                    {store.users.find((u) => u.id === a.actor)?.name} ·{' '}
                    {new Date(a.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                  </small>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title="A clear trail starts here"
            text="Profile changes, check-ins, attendance corrections, and approval decisions will appear here."
          />
        )}
      </Panel>
    </>
  );
}

export function PeopleView() {
  const { store, setStore, user, toast } = useCampus();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [modal, setModal] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState({
    name: '',
    email: '',
    role: 'student' as Role,
    department: 'Artificial Intelligence & Data Science',
    code: '',
  });
  if (user.role !== 'admin') return null;
  const users = store.users.filter(
    (u) =>
      (role === 'all' || u.role === role) &&
      `${u.name} ${u.email} ${u.code}`.toLowerCase().includes(search.toLowerCase()),
  );
  function addUser(e: FormEvent) {
    e.preventDefault();
    const email = draft.email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/i.test(email)) {
      setError('Enter a valid Gmail address for the demo account.');
      return;
    }
    if (
      store.users.some(
        (u) =>
          u.email.toLowerCase() === email ||
          u.code.toUpperCase() === draft.code.trim().toUpperCase(),
      )
    ) {
      setError('This Gmail address or member ID is already registered.');
      return;
    }
    const added: User = {
      ...draft,
      name: draft.name.trim(),
      department: draft.department.trim(),
      email,
      code: draft.code.trim().toUpperCase(),
      id: uid(),
      active: true,
      designation:
        draft.role === 'student'
          ? ''
          : draft.role === 'lecturer'
            ? 'Assistant Professor'
            : 'Principal',
      phone: '',
      semester: '5',
      section: 'A',
    };
    setStore((s) => ({
      ...s,
      users: [...s.users, added],
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: 'Member added',
          detail: `${added.name} registered as ${roleLabels[added.role]}.`,
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
    }));
    setModal(false);
    toast('Demo account added. You can now sign in with this Gmail.');
  }
  function toggleMember(target: User) {
    if (target.id === user.id) return;
    if (
      target.active &&
      store.requests.some(
        (r) =>
          ['Pending', 'Approved'].includes(r.status) &&
          r.end >= today() &&
          (r.userId === target.id || r.alternateId === target.id),
      )
    ) {
      toast('Resolve this member’s upcoming leave or coverage before deactivating.');
      return;
    }
    setStore((s) => ({
      ...s,
      users: s.users.map((u) => (u.id === target.id ? { ...u, active: !u.active } : u)),
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: target.active ? 'Member deactivated' : 'Member activated',
          detail: target.name,
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
    }));
    toast(`${target.name} ${target.active ? 'deactivated' : 'activated'}.`);
  }
  return (
    <>
      <Heading
        eyebrow="THE PEOPLE BEHIND THE PROGRESS"
        title="People"
        text="Manage demo accounts and keep your department connected."
      >
        <button
          className="button primary"
          onClick={() => {
            setError('');
            setDraft({
              name: '',
              email: '',
              role: 'student',
              department: 'Artificial Intelligence & Data Science',
              code: '',
            });
            setModal(true);
          }}
        >
          <Plus size={17} />
          Add member
        </button>
      </Heading>
      <Panel
        title="Campus directory"
        subtitle={`${store.users.filter((u) => u.active).length} active members`}
      >
        <div className="table-toolbar">
          <div className="input-icon">
            <Search size={17} />
            <input
              aria-label="Search members"
              placeholder="Search by name, Gmail, or ID…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter members by role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="all">All roles</option>
            {(['student', 'lecturer', 'admin'] as Role[]).map((r) => (
              <option key={r} value={r}>
                {roleLabels[r]}
              </option>
            ))}
          </select>
        </div>
        {users.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>ID / USN</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="member-cell">
                        <span className="avatar small">{initials(u.name)}</span>
                        <div>
                          <b>{u.name}</b>
                          <small className="table-subtext">{u.email}</small>
                        </div>
                      </div>
                    </td>
                    <td>{roleLabels[u.role]}</td>
                    <td>{u.code}</td>
                    <td>
                      <Status value={u.active ? 'Active' : 'Inactive'} />
                    </td>
                    <td>
                      {u.id === user.id ? (
                        <span className="muted">You</span>
                      ) : (
                        <button className="text-link" onClick={() => toggleMember(u)}>
                          {u.active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No members found" text="Try another search or add a new demo member." />
        )}
      </Panel>
      {modal && (
        <Modal title="Add a campus member" onClose={() => setModal(false)}>
          <form onSubmit={addUser}>
            <div className="form-grid">
              <label className="form-field">
                Full name
                <input
                  required
                  minLength={2}
                  maxLength={60}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label className="form-field">
                Role
                <select
                  value={draft.role}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value as Role })}
                >
                  {(['student', 'lecturer', 'admin'] as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {roleLabels[r]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field full-width">
                Gmail address
                <input
                  required
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                />
              </label>
              <label className="form-field">
                ID / USN
                <input
                  required
                  minLength={2}
                  maxLength={24}
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                />
              </label>
              <label className="form-field">
                Department
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={draft.department}
                  onChange={(e) => setDraft({ ...draft, department: e.target.value })}
                />
              </label>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <p className="field-hint">
              This creates a local demo account. It does not send an email or create a Google
              account.
            </p>
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={() => setModal(false)}>
                Cancel
              </button>
              <button className="button primary">
                <Plus size={16} />
                Add member
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
