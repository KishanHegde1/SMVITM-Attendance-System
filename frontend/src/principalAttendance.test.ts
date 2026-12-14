import { describe, expect, it } from 'vitest';
import { seedStore } from './domain';
import { migrateStore } from './storage';
import { attendanceSummary, recentDates, recordsForRole } from './principalAttendance';

describe('Principal attendance lists', () => {
  it('keeps student and lecturer records disjoint, including historical inactive members', () => {
    const store = seedStore();
    store.users.find((u) => u.id === 'alternate')!.active = false;
    const lecturers = recordsForRole(store, 'lecturer');
    const students = recordsForRole(store, 'student');
    expect(lecturers.some((r) => r.userId === 'alternate')).toBe(true);
    expect(lecturers.every((r) => ['lecturer', 'alternate'].includes(r.userId))).toBe(true);
    expect(students.every((r) => r.userId === 'student')).toBe(true);
    expect(lecturers.length + students.length).toBe(store.attendance.length);
  });
  it('excludes principal and unlinked records from both lists', () => {
    const store = seedStore();
    const baseline = recordsForRole(store, 'lecturer').length;
    store.attendance.push({ ...store.attendance[0], id: 'principal-record', userId: 'admin' });
    store.attendance.push({ ...store.attendance[0], id: 'unknown-record', userId: 'unknown' });
    expect(recordsForRole(store, 'lecturer')).toHaveLength(baseline);
    expect(
      recordsForRole(store, 'student').some((r) => ['admin', 'unknown'].includes(r.userId)),
    ).toBe(false);
  });
  it('excludes pending reviews from the rate and treats no records as unavailable', () => {
    const base = seedStore().attendance[0];
    expect(
      attendanceSummary([
        { ...base, status: 'Present' },
        { ...base, status: 'Late' },
        { ...base, status: 'On duty' },
        { ...base, status: 'Absent' },
        { ...base, status: 'Review pending' },
      ]),
    ).toEqual({ total: 4, present: 3, absent: 1, pending: 1, rate: 75 });
    expect(attendanceSummary([]).rate).toBeNull();
    expect(attendanceSummary([{ ...base, status: 'Review pending' }]).rate).toBeNull();
  });
  it('builds inclusive date windows correctly across month and year boundaries', () => {
    expect(recentDates('2026-01-02', 3)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02']);
    expect(recentDates('2024-03-01', 3)).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);
  });
});

describe('Existing demo account migration', () => {
  it('updates the principal and Rekha while retaining records, relationships, and added members', () => {
    const store = seedStore();
    delete store.demoRevision;
    store.users[2].name = 'Ananya Rao';
    store.users[2].email = 'ananya.campusflow@gmail.com';
    store.users[3].name = 'Meera Bhat';
    store.users.push({ ...store.users[0], id: 'custom', name: 'Custom member' });
    store.requests.push({
      id: 'leave',
      userId: 'lecturer',
      alternateId: 'alternate',
      type: 'Leave',
      start: '2026-11-02',
      end: '2026-11-02',
      reason: 'Example request',
      status: 'Pending',
      alternateStatus: 'Accepted',
    });
    const migrated = migrateStore(store);
    expect(migrated.users.find((u) => u.id === 'admin')).toMatchObject({
      name: 'Nagaraj Bhat',
      designation: 'Principal',
      email: 'admin.campusflow@gmail.com',
    });
    expect(migrated.users.find((u) => u.id === 'alternate')).toMatchObject({
      name: 'Rekha',
      email: 'rekha.campusflow@gmail.com',
    });
    expect(migrated.users.find((u) => u.id === 'custom')).toBe(store.users.at(-1));
    for (const key of ['attendance', 'requests', 'notices', 'audit'] as const)
      expect(migrated[key]).toBe(store[key]);
    expect(store.users[2].name).toBe('Ananya Rao');
  });
  it('runs once so subsequent profile edits are preserved', () => {
    const store = seedStore();
    store.users[3].name = 'My edited principal name';
    expect(migrateStore(store)).toBe(store);
  });
  it('renames the previous principal without replacing other saved profile fields', () => {
    const store = seedStore();
    store.demoRevision = 1;
    store.users[3].name = 'Dr. Arjun Rao';
    store.users[3].phone = '1234567890';
    store.users[2].name = 'Rekha Edited';
    const migrated = migrateStore(store);
    expect(migrated.users[3]).toMatchObject({ name: 'Nagaraj Bhat', phone: '1234567890' });
    expect(migrated.users[2].name).toBe('Rekha Edited');
    expect(migrated.attendance).toBe(store.attendance);
    expect(migrated.demoRevision).toBe(2);
  });
});
