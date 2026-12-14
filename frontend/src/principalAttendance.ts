import type { Attendance, Store } from './domain';

export type AttendanceGroup = 'lecturer' | 'student';

export function recordsForRole(store: Store, role: AttendanceGroup): Attendance[] {
  const ids = new Set(store.users.filter((u) => u.role === role).map((u) => u.id));
  return store.attendance.filter((record) => ids.has(record.userId));
}

export function attendanceSummary(records: Attendance[]) {
  const reviewed = records.filter((r) => r.status !== 'Review pending');
  const present = reviewed.filter((r) => ['Present', 'Late', 'On duty'].includes(r.status)).length;
  return {
    present,
    absent: reviewed.length - present,
    pending: records.length - reviewed.length,
    total: reviewed.length,
    rate: reviewed.length ? Math.round((present / reviewed.length) * 1000) / 10 : null,
  };
}

export function recentDates(end: string, days: number) {
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(`${end}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - (days - i - 1));
    return date.toISOString().slice(0, 10);
  });
}
