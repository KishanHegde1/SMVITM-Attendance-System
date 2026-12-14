import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  ShieldCheck,
} from 'lucide-react';
import { Panel, Empty, TextLink } from './components';
import { useCampus } from './context';
import { dateLabel, initials, today } from './domain';
import { attendanceSummary, recentDates, recordsForRole } from './principalAttendance';
import { downloadCsv } from './Views';

export default function PrincipalDashboard() {
  const { store, user, navigate } = useCampus();
  const [period, setPeriod] = useState(30);
  const dates = recentDates(today(), period);
  const inPeriod = (date: string) => date >= dates[0] && date <= today();
  const lecturers = recordsForRole(store, 'lecturer').filter((r) => inPeriod(r.date));
  const students = recordsForRole(store, 'student').filter((r) => inPeriod(r.date));
  const records = [...lecturers, ...students];
  const summary = attendanceSummary(records);
  const lectureSummary = attendanceSummary(lecturers);
  const studentSummary = attendanceSummary(students);
  const pending = store.requests.filter((r) => r.status === 'Pending');
  const reviewCount = store.attendance.filter((r) => r.status === 'Review pending').length;
  const members = store.users.filter((u) => u.active && u.role !== 'admin');
  const displayRate = (rate: number | null) => (rate === null ? '—' : `${rate}%`);
  const series = Array.from({ length: Math.min(7, period) }, (_, i) => {
    const slice = dates.slice(
      Math.floor((i * dates.length) / 7),
      Math.floor(((i + 1) * dates.length) / 7),
    );
    const first = slice[0];
    const last = slice[slice.length - 1];
    return {
      first,
      last,
      lecturers: attendanceSummary(lecturers.filter((r) => r.date >= first && r.date <= last)),
      students: attendanceSummary(students.filter((r) => r.date >= first && r.date <= last)),
    };
  });
  const metrics = [
    {
      label: 'Active lecturers',
      value: members.filter((u) => u.role === 'lecturer').length,
      note: 'Teaching faculty',
      icon: BookOpen,
    },
    {
      label: 'Active students',
      value: members.filter((u) => u.role === 'student').length,
      note: 'Enrolled members',
      icon: GraduationCap,
    },
    {
      label: 'Campus attendance',
      value: displayRate(summary.rate),
      note: `${summary.total} reviewed daily records`,
      icon: ClipboardCheck,
    },
    {
      label: 'Needs your attention',
      value: pending.length + reviewCount,
      note: `${pending.length} requests · ${reviewCount} attendance reviews`,
      icon: Clock3,
    },
  ];
  function exportOverview() {
    downloadCsv('smvitm-principal-overview.csv', [
      [
        'Group',
        'From',
        'Through',
        'Reviewed records',
        'Attended',
        'Absent',
        'Pending review',
        'Attendance %',
      ],
      ...[
        ['Lecturers', lectureSummary],
        ['Students', studentSummary],
      ].map(([name, data]) => {
        const s = data as typeof summary;
        return [name, dates[0], today(), s.total, s.present, s.absent, s.pending, s.rate ?? ''];
      }),
    ]);
  }
  return (
    <div className="principal-dashboard">
      <div className="page-heading">
        <div>
          <div className="eyebrow muted">
            PRINCIPAL’S OFFICE <span className="principal-demo">DEMO</span>
          </div>
          <h1>
            Your campus, at a glance<span className="heading-dot">.</span>
          </h1>
          <p>Welcome, {user.name}. A clear view of the people behind your campus.</p>
        </div>
        <div className="heading-actions">
          <button className="button secondary" onClick={exportOverview}>
            <ArrowDownToLine size={16} />
            Export overview
          </button>
          <label className="principal-period">
            <CalendarDays size={16} />
            <span className="sr-only">Overview period</span>
            <select value={period} onChange={(e) => setPeriod(Number(e.target.value))}>
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </select>
          </label>
        </div>
      </div>

      <div className="principal-metrics">
        {metrics.map(({ label, value, note, icon: Icon }, i) => (
          <section
            className="principal-metric"
            key={label}
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <div>
              <span>{label}</span>
              <Icon size={17} />
            </div>
            <strong>{value}</strong>
            <small>{note}</small>
          </section>
        ))}
      </div>

      <div className="principal-charts">
        <Panel
          title="Attendance health"
          subtitle={`${dateLabel(dates[0], { day: 'numeric', month: 'short' })} – ${dateLabel(today(), { day: 'numeric', month: 'short' })}`}
          action={<TextLink onClick={() => navigate('attendance')}>View lists</TextLink>}
        >
          <div
            className="principal-gauge"
            role="img"
            aria-label={`Campus attendance: ${summary.rate === null ? 'no reviewed records' : `${summary.rate} percent`}`}
          >
            <svg viewBox="0 0 260 160" aria-hidden="true">
              <path d="M 25 135 A 105 105 0 0 1 235 135" pathLength="100" className="gauge-track" />
              <path
                d="M 25 135 A 105 105 0 0 1 235 135"
                pathLength="100"
                className="gauge-fill"
                strokeDasharray={`${summary.rate || 0} 100`}
              />
            </svg>
            <div>
              <span>Overall attendance</span>
              <strong>{displayRate(summary.rate)}</strong>
              <small>{summary.present} attended records</small>
            </div>
          </div>
          <div className="principal-breakdown">
            <div>
              <span>
                <i className="series-dot" />
                Lecturers
              </span>
              <b>{displayRate(lectureSummary.rate)}</b>
            </div>
            <div>
              <span>
                <i className="series-dot student" />
                Students
              </span>
              <b>{displayRate(studentSummary.rate)}</b>
            </div>
            <div>
              <span>Awaiting review · selected period</span>
              <b>{summary.pending}</b>
            </div>
          </div>
        </Panel>
        <Panel
          title="Attendance trends"
          subtitle="Attended / reviewed records in each date range"
          action={<span className="principal-chart-label">DAILY RECORDS</span>}
        >
          <div className="principal-legend">
            <span>
              <i className="series-dot" />
              Lecturers
            </span>
            <span>
              <i className="series-dot student" />
              Students
            </span>
            <span>
              <i className="series-dot no-data" />
              No records
            </span>
          </div>
          <div className="principal-bar-chart">
            <div className="principal-chart-axis" aria-hidden="true">
              <span>100%</span>
              <span>50%</span>
              <span>0%</span>
            </div>
            <div className="principal-bar-groups">
              {series.map((bucket) => (
                <div className="principal-bar-group" key={bucket.first}>
                  <div className="principal-bars">
                    {(['lecturers', 'students'] as const).map((key) => (
                      <div
                        key={key}
                        className={`principal-bar ${key} ${bucket[key].rate === null ? 'no-data' : ''}`}
                        style={{ height: `${Math.max(bucket[key].rate || 0, 2)}%` }}
                        tabIndex={0}
                      >
                        <span className="bar-tooltip">
                          {dateLabel(bucket.first, { day: 'numeric', month: 'short' })}
                          {bucket.last !== bucket.first
                            ? ` – ${dateLabel(bucket.last, { day: 'numeric', month: 'short' })}`
                            : ''}
                          <br />
                          {key === 'lecturers' ? 'Lecturers' : 'Students'}:{' '}
                          {bucket[key].rate === null
                            ? 'No reviewed records'
                            : `${bucket[key].rate}% · ${bucket[key].total} records`}
                        </span>
                      </div>
                    ))}
                  </div>
                  <small>{dateLabel(bucket.last, { day: 'numeric', month: 'short' })}</small>
                </div>
              ))}
            </div>
          </div>
          <p className="principal-chart-note">
            Present, late, and on-duty records count as attended. Pending reviews are excluded.
          </p>
        </Panel>
      </div>

      <div className="principal-bottom-grid">
        <Panel
          title="Campus members"
          subtitle="Active lecturers and students · selected period"
          action={<TextLink onClick={() => navigate('people')}>Manage people</TextLink>}
        >
          {members.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Role</th>
                    <th>ID / USN</th>
                    <th>Attendance</th>
                  </tr>
                </thead>
                <tbody>
                  {members.slice(0, 6).map((member) => {
                    const memberSummary = attendanceSummary(
                      records.filter((r) => r.userId === member.id),
                    );
                    return (
                      <tr key={member.id}>
                        <td>
                          <div className="member-cell">
                            <span
                              className={`avatar small ${member.role === 'student' ? 'student-avatar' : ''}`}
                            >
                              {initials(member.name)}
                            </span>
                            <div>
                              <b>{member.name}</b>
                              <small className="table-subtext">{member.department}</small>
                            </div>
                          </div>
                        </td>
                        <td>{member.role === 'lecturer' ? 'Lecturer' : 'Student'}</td>
                        <td>{member.code}</td>
                        <td>
                          <span className="principal-rate">{displayRate(memberSummary.rate)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No active members" text="Add a lecturer or student from People." />
          )}
          <div className="table-footer">
            Showing {Math.min(members.length, 6)} of {members.length} members ·{' '}
            <button className="text-link" onClick={() => navigate('attendance')}>
              Open separate attendance lists <ArrowUpRight size={14} />
            </button>
          </div>
        </Panel>
        <section className="principal-action-card">
          <span className="principal-shield">
            <ShieldCheck size={27} />
          </span>
          <span className="eyebrow">YOUR NEXT STEPS</span>
          <h2>
            A little oversight.
            <br />A smoother campus.
          </h2>
          <p>
            {pending.length + reviewCount
              ? 'Your review keeps campus records moving.'
              : 'Your review queue is clear. Explore attendance or manage your campus members.'}
          </p>
          <button onClick={() => navigate('requests')}>
            <span>
              Leave & approvals <b>{pending.length}</b>
            </span>
            <ArrowUpRight size={17} />
          </button>
          <button onClick={() => navigate('attendance')}>
            <span>
              Attendance reviews <b>{reviewCount}</b>
            </span>
            <ArrowUpRight size={17} />
          </button>
          <small>Frontend demo · changes stay in this browser</small>
        </section>
      </div>
    </div>
  );
}
