import type { Store } from './domain';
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
