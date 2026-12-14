import { describe, expect, it } from 'vitest';
import {
  alternateConflict,
  approvalError,
  csvCell,
  datesBetween,
  permissions,
  scheduleFor,
  seedStore,
  today,
  validateRequest,
  type LeaveRequest,
} from './domain';
function nextDay(day: number) {
  const date = new Date(`${today()}T12:00:00`);
  do {
    date.setDate(date.getDate() + 1);
  } while (date.getDay() !== day);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
const request = (date = nextDay(1)): LeaveRequest => ({
  id: 'test',
  userId: 'lecturer',
  type: 'Leave',
  start: date,
  end: date,
  reason: 'Attending an academic conference.',
  alternateId: 'alternate',
  alternateStatus: 'Pending',
  status: 'Pending',
});
describe('Role-specific frontend access', () => {
  it('keeps approvals and administration out of the student workspace', () => {
    expect(permissions.student).not.toContain('requests');
    expect(permissions.student).not.toContain('people');
    expect(permissions.student).not.toContain('reports');
  });
  it('limits member administration to admins', () => {
    expect(permissions.lecturer).not.toContain('people');
    expect(permissions.admin).toContain('people');
  });
  it('shows students academic sessions and lecturers their own duties', () => {
    const s = seedStore();
    expect(scheduleFor(s.users[0], nextDay(1))).toHaveLength(5);
    expect(scheduleFor(s.users[1], nextDay(1)).every((d) => d.facultyId === 'lecturer')).toBe(true);
  });
});
describe('Leave and alternate workflow', () => {
  it('allows an available alternate on a Monday', () =>
    expect(validateRequest(request(), seedStore())).toBeNull());
  it('blocks approval until alternate acceptance', () =>
    expect(approvalError(request(), seedStore())).toMatch(/must accept/));
  it('allows approval after explicit acceptance and conflict recheck', () =>
    expect(approvalError({ ...request(), alternateStatus: 'Accepted' }, seedStore())).toBeNull());
  it('rejects an overlapping Friday timetable', () =>
    expect(alternateConflict(request(nextDay(5)), seedStore())).toMatch(/Timetable conflict/));
  it('rejects self-nomination', () =>
    expect(alternateConflict({ ...request(), alternateId: 'lecturer' }, seedStore())).toMatch(
      /another active lecturer/,
    ));
  it('rejects inactive alternates', () => {
    const s = seedStore();
    s.users[2].active = false;
    expect(alternateConflict(request(), s)).toMatch(/active lecturer/);
  });
  it('rechecks approved absences before approval', () => {
    const s = seedStore();
    const r = { ...request(), alternateStatus: 'Accepted' as const };
    s.requests.push({
      ...r,
      id: 'absence',
      userId: 'alternate',
      alternateId: 'lecturer',
      status: 'Approved',
    });
    expect(approvalError(r, s)).toMatch(/approved leave/);
  });
  it('blocks duplicate overlapping requests', () => {
    const s = seedStore();
    s.requests.push({ ...request(), id: 'existing' });
    expect(validateRequest(request(), s)).toMatch(/already have/);
  });
  it('checks accepted substitute commitments too', () => {
    const s = seedStore();
    s.requests.push({ ...request(), id: 'commitment', alternateStatus: 'Accepted' });
    expect(alternateConflict(request(), s)).toMatch(/Timetable conflict/);
  });
  it('requires a useful reason', () =>
    expect(validateRequest({ ...request(), reason: 'short' }, seedStore())).toMatch(
      /10 characters/,
    ));
  it('does not approve cancelled requests', () =>
    expect(
      approvalError(
        { ...request(), status: 'Cancelled', alternateStatus: 'Accepted' },
        seedStore(),
      ),
    ).toMatch(/Only pending/));
  it('rejects reversed dates and past dates', () => {
    expect(validateRequest({ ...request(), end: '2000-01-01' }, seedStore())).toMatch(/valid date/);
    expect(validateRequest(request('2000-01-01'), seedStore())).toMatch(/today or later/);
  });
  it('bounds date iteration and rejects overlong requests', () => {
    expect(datesBetween('2026-01-01', '2030-01-01')).toHaveLength(32);
    expect(
      alternateConflict({ ...request(), start: '2026-01-01', end: '2030-01-01' }, seedStore()),
    ).toMatch(/31 days/);
  });
});
describe('CSV export', () => {
  it('escapes quote and comma characters', () => expect(csvCell('A, "B"')).toBe('"A, ""B"""'));
  it('neutralizes spreadsheet formula injection', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+123')).toBe('"\'+123"');
  });
});
