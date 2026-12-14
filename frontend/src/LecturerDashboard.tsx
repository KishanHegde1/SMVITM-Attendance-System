import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileCheck2,
  FlaskConical,
  MapPin,
  ScanFace,
} from 'lucide-react';
import { Empty, Status } from './components';
import { useCampus } from './context';
import { dateLabel, scheduleFor, timeNow, today } from './domain';
import { attendanceSummary } from './principalAttendance';

const categories = ['All duties', 'Lectures', 'Laboratories', 'Other duties'] as const;
type Category = (typeof categories)[number];
export default function LecturerDashboard() {
  const { store, user, navigate } = useCampus();
  const [date, setDate] = useState(today());
  const [category, setCategory] = useState<Category>('All duties');
  const schedule = scheduleFor(user, date);
  const filtered = schedule.filter(
    (d) =>
      category === 'All duties' ||
      (category === 'Lectures'
        ? d.kind === 'Lecture'
        : category === 'Laboratories'
          ? d.kind === 'Laboratory'
          : !['Lecture', 'Laboratory'].includes(d.kind)),
  );
  const summary = attendanceSummary(store.attendance.filter((r) => r.userId === user.id));
  const arrival = store.attendance.find((r) => r.userId === user.id && r.date === today());
  const pending = store.requests.filter((r) => r.userId === user.id && r.status === 'Pending');
  const assignments = store.requests.filter(
    (r) => r.alternateId === user.id && r.status === 'Pending' && r.alternateStatus === 'Pending',
  );
  const nextDuty =
    date < today() ? undefined : filtered.find((d) => date !== today() || d.end > timeNow());
  const notices = store.notices.filter((n) => n.userId === user.id).slice(0, 2);
  function changeDay(offset: number) {
    const value = new Date(`${date}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + offset);
    setDate(value.toISOString().slice(0, 10));
  }
  const shortcuts = [
    {
      title: 'Take attendance',
      note: 'Open the camera',
      tag: 'FACE SCAN',
      icon: ScanFace,
      page: 'scanner' as const,
      color: 'lime',
    },
    {
      title: 'My check-in',
      note: arrival ? arrival.status : 'Record your arrival',
      tag: arrival?.checkout ? 'DAY COMPLETE' : arrival ? 'RECORDED' : 'NOT CHECKED IN',
      icon: CheckCheck,
      page: 'attendance' as const,
      color: 'purple',
    },
    {
      title: 'Leave & coverage',
      note: `${pending.length} pending · ${assignments.length} to accept`,
      tag: 'REQUESTS',
      icon: FileCheck2,
      page: 'requests' as const,
      color: 'amber',
    },
    {
      title: 'My reports',
      note: 'Explore your records',
      tag: 'INSIGHTS',
      icon: BarChart3,
      page: 'reports' as const,
      color: 'cyan',
    },
  ];
  return (
    <div className="lecturer-dashboard">
      <div className="lecturer-title-row">
        <div>
          <span className="eyebrow muted">YOUR TEACHING WORKSPACE</span>
          <h1>A little focus. A better day.</h1>
          <p>Welcome, {user.name}. Make room for what matters.</p>
        </div>
        <span className="lecturer-local">
          <i /> FRONTEND DEMO
        </span>
      </div>
      <div className="lecturer-controls">
        <div className="lecturer-pills" role="group" aria-label="Filter scheduled duties">
          {categories.map((item) => (
            <button
              key={item}
              aria-pressed={category === item}
              className={category === item ? 'active' : ''}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="lecturer-date">
          <button aria-label="Previous day" onClick={() => changeDay(-1)}>
            <ChevronLeft size={17} />
          </button>
          <label>
            <CalendarDays size={15} />
            <input
              aria-label="Schedule date"
              type="date"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
            />
          </label>
          <button aria-label="Next day" onClick={() => changeDay(1)}>
            <ChevronRight size={17} />
          </button>
          <button className="lecturer-today" onClick={() => setDate(today())}>
            Today
          </button>
        </div>
      </div>
      <div className="lecturer-console">
        <div className="lecturer-top-grid">
          <section className="lecturer-day-card">
            <div className="lecturer-sky" aria-hidden="true">
              <div className="lecturer-moon" />
              <div className="lecturer-cloud one" />
              <div className="lecturer-cloud two" />
              <svg className="lecturer-campus" viewBox="0 0 600 220" preserveAspectRatio="none">
                <path d="M0 170H45V130H90V155H145V105H210V135H230V90L300 48L370 90V135H395V105H455V150H500V120H550V166H600V220H0Z" />
                <path className="campus-roof" d="M225 90L300 43L375 90ZM263 130H337V220H263Z" />
                {[160, 185, 245, 275, 305, 335, 405, 430, 510, 535].map((x) => (
                  <rect
                    key={x}
                    x={x}
                    y={x > 250 && x < 340 ? 105 : 145}
                    width="7"
                    height="13"
                    rx="1"
                  />
                ))}
              </svg>
            </div>
            <div className="lecturer-day-top">
              <span>
                <MapPin size={14} /> SMVITM, Bantakal
              </span>
              <span className="lecturer-day-badge">{date === today() ? 'TODAY' : 'TIMETABLE'}</span>
            </div>
            <div className="lecturer-day-body">
              <div>
                <span className="lecturer-day-number">
                  {String(filtered.length).padStart(2, '0')}
                  <span>
                    scheduled
                    <br />
                    {category === 'Lectures'
                      ? 'lectures'
                      : category === 'Laboratories'
                        ? 'labs'
                        : 'duties'}
                  </span>
                </span>
                <p>{dateLabel(date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
              </div>
              <div className="lecturer-glass-stats">
                <div>
                  <BookOpen size={18} />
                  <strong>{schedule.filter((d) => d.kind === 'Lecture').length}</strong>
                  <span>Lectures</span>
                </div>
                <div>
                  <FlaskConical size={18} />
                  <strong>{schedule.filter((d) => d.kind === 'Laboratory').length}</strong>
                  <span>Labs</span>
                </div>
              </div>
            </div>
            <button className="lecturer-next" onClick={() => navigate('schedule')}>
              <div>
                <small>{nextDuty ? 'NEXT IN THIS VIEW' : 'YOUR TIMETABLE'}</small>
                <b>
                  {nextDuty
                    ? nextDuty.title
                    : filtered.length
                      ? 'No upcoming duties in this view'
                      : 'A little breathing room'}
                </b>
                <span>
                  {nextDuty
                    ? `${nextDuty.time} – ${nextDuty.end} · ${nextDuty.room}`
                    : 'Open your full timetable to plan ahead.'}
                </span>
              </div>
              <ArrowUpRight size={22} />
            </button>
          </section>
          <section className="lecturer-presence">
            <div className="lecturer-card-heading">
              <h2>My campus presence</h2>
              <button className="text-link" onClick={() => navigate('attendance')}>
                See all <ArrowUpRight size={13} />
              </button>
            </div>
            <div className="lecturer-presence-status">
              <span>Today’s status</span>
              {arrival ? (
                <Status value={arrival.status} />
              ) : (
                <span className="lecturer-unrecorded">Not checked in</span>
              )}
            </div>
            <div
              className="lecturer-ring"
              role="img"
              aria-label={
                summary.rate === null
                  ? 'No reviewed attendance records'
                  : `Overall attendance ${summary.rate} percent`
              }
            >
              <svg viewBox="0 0 160 160" aria-hidden="true">
                <circle cx="80" cy="80" r="65" className="lecturer-ring-track" />
                <circle
                  cx="80"
                  cy="80"
                  r="65"
                  pathLength="100"
                  strokeDasharray={`${summary.rate || 0} 100`}
                  className="lecturer-ring-value"
                />
              </svg>
              <div>
                <strong>{summary.rate === null ? '—' : `${summary.rate}%`}</strong>
                <span>Attendance</span>
              </div>
            </div>
            <div className="lecturer-presence-foot">
              <div>
                <b>{summary.present}</b>
                <span>Days attended</span>
              </div>
              <div>
                <b>{summary.pending}</b>
                <span>Awaiting review</span>
              </div>
            </div>
            <small className="lecturer-record-note">
              Based on {summary.total} reviewed daily records
            </small>
          </section>
        </div>
        <div className="lecturer-lower-grid">
          <section className="lecturer-shortcuts" aria-label="Lecturer quick actions">
            {shortcuts.map(({ title, note, tag, icon: Icon, page, color }) => (
              <button
                key={page}
                className={`lecturer-shortcut ${color}`}
                onClick={() => navigate(page)}
              >
                <span className="lecturer-shortcut-tag">
                  {tag}
                  <ArrowUpRight size={13} />
                </span>
                <span className="lecturer-shortcut-icon">
                  <Icon size={24} />
                </span>
                <b>{title}</b>
                <small>{note}</small>
              </button>
            ))}
          </section>
          <section className="lecturer-agenda">
            <div className="lecturer-card-heading">
              <div>
                <h2>Your daily agenda</h2>
                <p>
                  {dateLabel(date, { day: 'numeric', month: 'short' })} · {category}
                </p>
              </div>
              <button className="text-link" onClick={() => navigate('schedule')}>
                Full timetable <ArrowUpRight size={13} />
              </button>
            </div>
            {filtered.length ? (
              <div className="lecturer-session-grid">
                {filtered.map((d) => (
                  <button
                    className="lecturer-session"
                    key={d.id}
                    onClick={() => navigate('schedule')}
                  >
                    <div className="lecturer-session-top">
                      <span>{d.code}</span>
                      {d.kind === 'Laboratory' ? (
                        <FlaskConical size={16} />
                      ) : (
                        <BookOpen size={16} />
                      )}
                    </div>
                    <h3>{d.title}</h3>
                    <span className="lecturer-session-kind">{d.kind}</span>
                    <div className="lecturer-session-time">
                      <Clock3 size={13} />
                      {d.time} – {d.end}
                    </div>
                    <div className="lecturer-session-room">
                      <MapPin size={13} />
                      {d.room}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <Empty
                title="No duties in this view"
                text="Choose another date or category to explore your timetable."
              />
            )}
          </section>
        </div>
      </div>
      <div className="lecturer-updates">
        <div className="lecturer-update-heading">
          <Bell size={18} />
          <h2>Campus updates</h2>
          <button className="text-link" onClick={() => navigate('notifications')}>
            View all <ArrowRight size={14} />
          </button>
        </div>
        {notices.length ? (
          notices.map((notice) => (
            <button
              key={notice.id}
              className="lecturer-notice"
              onClick={() => navigate('notifications')}
            >
              <span className={notice.read ? '' : 'unread'} />
              <div>
                <b>{notice.title}</b>
                <p>{notice.text}</p>
              </div>
              <ArrowUpRight size={17} />
            </button>
          ))
        ) : (
          <p className="lecturer-no-notices">
            You’re all caught up. New campus updates will appear here.
          </p>
        )}
      </div>
    </div>
  );
}
