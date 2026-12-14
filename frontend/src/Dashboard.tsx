import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  MapPin,
  Sparkles,
  TrendingUp,
  Users,
  ScanFace,
} from 'lucide-react';
import { Badge, Empty, Panel, TextLink } from './components';
import { useCampus } from './context';
import { dateLabel, scheduleFor, today } from './domain';

export default function Dashboard() {
  const { store, user, navigate } = useCampus();
  const isStudent = user.role === 'student';
  const isAdmin = user.role === 'admin';
  const records = store.attendance
    .filter((a) =>
      isAdmin
        ? store.users.some((member) => member.id === a.userId && member.role === 'lecturer')
        : a.userId === user.id,
    )
    .filter((a) => a.status !== 'Review pending');
  const attended = records.filter((a) => ['Present', 'Late', 'On duty'].includes(a.status)).length;
  const rate = records.length ? Math.round((attended / records.length) * 1000) / 10 : 0;
  const schedule = scheduleFor(user, today());
  const pending = store.requests.filter(
    (r) => r.status === 'Pending' && (isAdmin || r.userId === user.id || r.alternateId === user.id),
  );
  const stats = isAdmin
    ? [
        {
          title: 'Active members',
          value: String(store.users.filter((u) => u.active).length).padStart(2, '0'),
          note: 'Across your department',
          icon: Users,
          color: 'mint',
        },
        {
          title: 'Faculty attendance',
          value: `${rate}%`,
          note: 'From available demo records',
          icon: ClipboardCheck,
          color: 'blue',
        },
        {
          title: 'Awaiting approval',
          value: String(pending.length).padStart(2, '0'),
          note: 'Leave & on-duty requests',
          icon: Clock3,
          color: 'peach',
        },
        {
          title: 'Scheduled today',
          value: String(schedule.length).padStart(2, '0'),
          note: 'Classes & academic duties',
          icon: CalendarDays,
          color: 'lilac',
        },
      ]
    : [
        {
          title: 'Overall attendance',
          value: `${rate}%`,
          note: rate >= 75 ? 'Above the 75% demo target' : 'Below the 75% demo target',
          icon: ClipboardCheck,
          color: 'mint',
        },
        {
          title: isStudent ? 'Days attended' : 'Days on campus',
          value: String(attended).padStart(2, '0'),
          note: `Of ${records.length} recorded working days`,
          icon: BookOpen,
          color: 'blue',
        },
        {
          title: isStudent ? 'Classes today' : 'Duties today',
          value: String(schedule.length).padStart(2, '0'),
          note: schedule.length
            ? `Starting at ${schedule[0].time}`
            : 'A little breathing room today',
          icon: CalendarDays,
          color: 'peach',
        },
        {
          title: isStudent ? 'Days absent' : 'Pending requests',
          value: String(
            isStudent ? records.filter((a) => a.status === 'Absent').length : pending.length,
          ).padStart(2, '0'),
          note: isStudent ? 'Stay consistent. Keep growing.' : 'We’ll keep you in the loop',
          icon: isStudent ? Clock3 : Users,
          color: 'lilac',
        },
      ];
  const notices = store.notices.filter((n) => n.userId === user.id).slice(0, 2);
  const chartValues = Array.from({ length: 7 }, (_, i) => {
    const slice = records.slice(0, Math.max(1, Math.ceil((records.length * (i + 1)) / 7)));
    return slice.length
      ? (slice.filter((a) => ['Present', 'Late', 'On duty'].includes(a.status)).length /
          slice.length) *
          100
      : 0;
  });
  const points = chartValues.map((v, i) => `${50 + i * 73},${175 - v * 1.35}`).join(' ');
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow muted">YOUR DAY, AT A GLANCE</div>
          <h1>
            Let’s make today count<span className="heading-dot">.</span>
          </h1>
          <p>Here’s what’s happening in your academic world.</p>
        </div>
        <div className="heading-actions">
          {user.role === 'lecturer' && (
            <button className="button primary" onClick={() => navigate('scanner')}>
              <ScanFace size={17} />
              Take attendance
            </button>
          )}
          <div className="date-pill">
            <CalendarDays size={16} />
            {dateLabel(today(), {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </div>
        </div>
      </div>
      <section className="welcome-banner">
        <div className="welcome-copy">
          <Badge tone="hero">
            <Sparkles size={13} /> YOUR CAMPUS COMPANION
          </Badge>
          <h2>
            {isAdmin ? (
              <>
                A connected campus.
                <br />A clearer perspective.
              </>
            ) : isStudent ? (
              <>
                A little consistency.
                <br />A lot of progress.
              </>
            ) : (
              <>
                Inspire a little more.
                <br />
                We’ll handle the everyday.
              </>
            )}
          </h2>
          <p>
            {isAdmin
              ? 'Keep your department in sync, one thoughtful decision at a time.'
              : isStudent
                ? 'Every class is a step forward. Let’s keep your momentum going.'
                : 'Your classes, academic duties, and approvals. All in one place.'}
          </p>
          <button
            className="hero-button"
            onClick={() => navigate(isAdmin ? 'requests' : 'schedule')}
          >
            {isAdmin ? 'Review requests' : 'View my timetable'}
            <ArrowRight size={17} />
          </button>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-ring ring-one" />
          <div className="hero-ring ring-two" />
          <span className="hero-star star-one">✦</span>
          <span className="hero-star star-two">✧</span>
          <div className="floating-pill">
            <span className="check-circle">
              <Check size={13} />
            </span>{' '}
            Little steps. Big futures.
          </div>
          <div className="hero-calendar">
            <div className="calendar-binders">
              <i />
              <i />
            </div>
            <div className="calendar-top">YOUR NEXT CHAPTER</div>
            <GraduationCap size={80} strokeWidth={1.25} />
            <div className="calendar-line" />
            <div className="calendar-line short" />
          </div>
          <div className="floating-square">
            <BookOpen size={25} />
          </div>
        </div>
      </section>
      <div className="stats-grid">
        {stats.map((s) => (
          <section className="stat-card" key={s.title}>
            <div className="stat-top">
              <span>{s.title}</span>
              <span className={`stat-icon ${s.color}`}>
                <s.icon size={19} />
              </span>
            </div>
            <div className="stat-value">
              {s.value}
              <span className="stat-spark">
                {s.title.includes('attendance') ? <TrendingUp size={25} /> : null}
              </span>
            </div>
            <p>
              {s.title.includes('attendance') && <span className="green-dot" />}
              {s.note}
            </p>
          </section>
        ))}
      </div>
      <div className="dashboard-columns">
        <div className="dashboard-left">
          <Panel
            title="Attendance overview"
            subtitle="Small habits. A strong academic record."
            action={
              <button className="select-like" onClick={() => navigate('attendance')}>
                All records <ChevronRight size={14} />
              </button>
            }
          >
            <div className="chart-topline">
              <div className="chart-legend">
                <span className="green-dot" /> Cumulative attendance{' '}
                <span className="legend-dash" />
                75% demo target
              </div>
              <span className="chart-rate">
                {rate}% <TrendingUp size={15} />
              </span>
            </div>
            <div
              className="chart"
              role="img"
              aria-label={`Cumulative attendance trend, currently ${rate} percent. Demo target 75 percent.`}
            >
              <svg viewBox="0 0 540 215">
                <defs>
                  <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#12a17e" stopOpacity=".19" />
                    <stop offset="100%" stopColor="#12a17e" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[0, 25, 50, 75, 100].map((v) => (
                  <g key={v}>
                    <text x="6" y={179 - v * 1.35}>
                      {v}%
                    </text>
                    <line
                      x1="45"
                      x2="510"
                      y1={175 - v * 1.35}
                      y2={175 - v * 1.35}
                      className={v === 75 ? 'target-line' : 'grid-line'}
                    />
                  </g>
                ))}
                <polygon points={`50,175 ${points} 488,175`} fill="url(#chart-fill)" />
                <polyline
                  points={points}
                  fill="none"
                  stroke="#0a9774"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {chartValues.map((v, i) => (
                  <circle
                    key={i}
                    cx={50 + i * 73}
                    cy={175 - v * 1.35}
                    r={i === 6 ? 5 : 3}
                    fill="var(--panel)"
                    stroke="#0a9774"
                    strokeWidth="2"
                  />
                ))}
                <text x="45" y="205">
                  First record
                </text>
                <text x="239" y="205">
                  Recorded period
                </text>
                <text x="458" y="205">
                  Latest
                </text>
              </svg>
            </div>
            <div className="chart-footer">
              <span>
                <Sparkles size={15} />
                {rate >= 75
                  ? 'Looking good! Your attendance is on track.'
                  : 'Every day is a chance to build your momentum.'}
              </span>
              <TextLink onClick={() => navigate('attendance')}>View details</TextLink>
            </div>
          </Panel>
          <Panel
            title={isStudent ? 'Your academic snapshot' : 'Your workspace, in focus'}
            subtitle={
              isStudent
                ? `Semester ${user.semester} · ${user.department}`
                : 'Everything you need to keep your day moving.'
            }
            action={<span className="small-label">{isStudent ? '2026–27' : 'QUICK ACCESS'}</span>}
          >
            <div className="quick-cards">
              {(isStudent
                ? [
                    {
                      icon: BookOpen,
                      title: 'Know your schedule',
                      text: 'Lectures, labs, and a little room to grow.',
                      page: 'schedule' as const,
                      color: 'blue',
                    },
                    {
                      icon: ClipboardCheck,
                      title: 'Make every day count',
                      text: 'Your presence. Your progress. Your record.',
                      page: 'attendance' as const,
                      color: 'mint',
                    },
                  ]
                : [
                    {
                      icon: ClipboardCheck,
                      title: isAdmin ? 'Review attendance' : 'Check in for today',
                      text: isAdmin
                        ? 'Review faculty check-ins and exceptions.'
                        : 'Record your arrival for manual review.',
                      page: 'attendance' as const,
                      color: 'mint',
                    },
                    {
                      icon: ArrowDownToLine,
                      title: 'Turn records into insights',
                      text: 'Explore your data and download a report.',
                      page: 'reports' as const,
                      color: 'blue',
                    },
                  ]
              ).map((item) => (
                <button className="quick-card" key={item.title} onClick={() => navigate(item.page)}>
                  <span className={`stat-icon ${item.color}`}>
                    <item.icon size={21} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                  <ArrowUpRight className="quick-arrow" size={19} />
                </button>
              ))}
            </div>
          </Panel>
        </div>
        <div className="dashboard-right">
          <Panel
            title="Today’s schedule"
            subtitle={`${dateLabel(today(), { weekday: 'long' })} · ${schedule.length} sessions`}
            action={<span className="today-dot">TODAY</span>}
          >
            {schedule.length ? (
              <div className="timeline">
                {schedule.slice(0, 4).map((d, i) => (
                  <button
                    className={`timeline-item ${i === 0 ? 'first' : ''}`}
                    key={d.id}
                    onClick={() => navigate('schedule')}
                  >
                    <div className="timeline-marker">
                      <span />
                    </div>
                    <div className="timeline-content">
                      <div className="timeline-meta">
                        <span>
                          {d.time} – {d.end}
                        </span>
                        <span className={`type-tag ${d.kind === 'Laboratory' ? 'lab' : ''}`}>
                          {d.kind === 'Happy Hour' ? 'Mentoring' : d.kind}
                        </span>
                      </div>
                      <h3>{d.title}</h3>
                      <p>
                        <MapPin size={12} />
                        {d.room}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <Empty
                title="A quieter day ahead"
                text="No sessions scheduled today. See the full timetable for the week."
              />
            )}
            <button className="panel-bottom-link" onClick={() => navigate('schedule')}>
              View full timetable
              <ArrowRight size={15} />
            </button>
          </Panel>
          <Panel
            title="Campus updates"
            action={<TextLink onClick={() => navigate('notifications')}>View all</TextLink>}
          >
            <div className="updates-list">
              {notices.map((n) => (
                <button
                  key={n.id}
                  className="update-item"
                  onClick={() => navigate('notifications')}
                >
                  <span className="update-icon">
                    <Sparkles size={17} />
                  </span>
                  <div>
                    <h3>{n.title}</h3>
                    <p>{n.text}</p>
                    <small>
                      {new Date(n.date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })}{' '}
                      · SMVITM
                    </small>
                  </div>
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
