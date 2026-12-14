import { seedStore, type Store } from './domain';
import type { Member } from './auth';
const key = (member: Member) => 'smvitm-sample-v1-' + member.id + '-' + member.role;
export function migrateStore(saved: Store): Store {
  if ((saved.demoRevision || 0) >= 2) return saved;
  return {
    ...saved,
    demoRevision: 2,
    users: saved.users.map((user) => {
      if (user.id === 'admin' && user.role === 'admin')
        return {
          ...user,
          name: 'Nagaraj Bhat',
          ...((saved.demoRevision || 0) < 1
            ? { designation: 'Principal', department: 'Principal’s Office', code: 'PRN-001' }
            : {}),
        };
      if ((saved.demoRevision || 0) < 1 && user.id === 'alternate' && user.role === 'lecturer')
        return {
          ...user,
          name: 'Rekha',
          email:
            user.email === 'ananya.campusflow@gmail.com'
              ? 'rekha.campusflow@gmail.com'
              : user.email,
        };
      return user;
    }),
  };
}
export function loadStore(member: Member): Store {
  // The sample timetable uses a slot per role. Only the server assigns that role.
  const store = seedStore();
  const slot = store.users.find((user) => user.id === member.role)!;
  Object.assign(slot, {
    name: member.name,
    code: '',
    department: '',
    section: '',
    semester: '',
    designation: member.role === 'admin' ? 'Principal' : '',
  });
  try {
    const saved = JSON.parse(localStorage.getItem(key(member)) || 'null');
    if (
      saved?.version === 1 &&
      ['users', 'attendance', 'requests', 'notices', 'audit'].every((k) =>
        Array.isArray(saved[k]),
      ) &&
      saved.users.some((u: Store['users'][number]) => u.id === member.role)
    )
      Object.assign(store, migrateStore(saved));
  } catch {
    // Recover from unavailable browser storage.
  }
  const current = store.users.find((user) => user.id === member.role)!;
  Object.assign(current, {
    role: member.role,
    email: member.email,
    active: true,
    name: member.role === 'admin' ? member.name : current.name || member.name,
  });
  return store;
}
export function saveStore(data: Store, member: Member): boolean {
  try {
    const users = data.users.map((user) =>
      user.id === member.role ? { ...user, email: '' } : user,
    );
    localStorage.setItem(key(member), JSON.stringify({ ...data, users }));
    return true;
  } catch {
    return false;
  }
}
export function readPreference(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
export function writePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preferences remain available for this session. */
  }
}
