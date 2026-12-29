import { createAuthClient } from '@neon/neon-js/auth';
import type { Role } from './domain';

const api = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
export const callbackURL = window.location.origin + '/';
export type Member = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isHod?: boolean;
  department?: string;
  expiresAt: string;
  serverTime: string;
};
export type Access =
  | {
      kind: 'profile';
      name: string;
      email: string;
      departments: string[];
      appointed?: boolean;
      assignedRole?: string;
      department?: string;
    }
  | { kind: 'checking' | 'unavailable' | 'signout-failed' }
  | { kind: 'login'; message?: string }
  | { kind: 'verify' | 'pending' | 'disabled'; email: string; department?: string }
  | {
      kind: 'approved';
      member: Member | (Omit<Member, 'role'> & { role: 'handler' });
      deadline: number;
    };

async function init() {
  const response = await fetch(api + '/auth/config', {
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error('Authentication unavailable');
  const { authUrl } = await response.json();
  return createAuthClient(authUrl);
}
let client: ReturnType<typeof init> | undefined;
export function auth() {
  return (client ??= init().catch((error) => {
    client = undefined;
    throw error;
  }));
}

async function getSession() {
  const result = await (
    await auth()
  ).getSession({ fetchOptions: { headers: { 'X-Force-Fetch': 'true' } } });
  if (result.error) throw new Error('Session check failed');
  return result.data;
}
type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;
function request(session: Session, path: string, body?: unknown) {
  return fetch(api + path, {
    method: body === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: 'Bearer ' + session.session.token,
      'X-Session-Id': session.session.id,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}
export function prepareScanSession() {
  return getSession().catch(() => null);
}

export async function collegeRequest(path: string, body?: unknown, pending = getSession()) {
  const session = await pending;
  if (!session) throw new Error('Sign in again');
  const result = await request(session, path, body);
  if (!result.ok) throw new Error(String(result.status));
  return result.json();
}

export async function signOut() {
  const result = await (await auth()).signOut();
  if (result.error) throw new Error('Sign out failed');
}
async function resolveAccess(): Promise<Access> {
  const session = await getSession();
  if (!session) return { kind: 'login' };
  const email = session.user.email;
  const start = Date.now();
  const response = await request(session, '/session', {});
  const data = await response.json();
  if (response.ok && data.state === 'profile') return { ...data, kind: 'profile', email };
  if (response.ok && data.state === 'pending')
    return { kind: 'pending', email, department: data.department };
  if (response.status === 403) {
    if (data.detail === 'unverified') return { kind: 'verify', email };
    if (data.detail === 'pending' || data.detail === 'disabled')
      return { kind: data.detail, email };
  }
  if (response.status === 401) {
    await signOut();
    return { kind: 'login', message: 'Your session has ended. Please sign in again.' };
  }
  if (!response.ok || !['student', 'lecturer', 'admin', 'handler'].includes(data.role))
    throw new Error('Access unavailable');
  const remaining = Date.parse(data.expiresAt) - Date.parse(data.serverTime);
  if (!Number.isFinite(remaining)) throw new Error('Invalid deadline');
  return { kind: 'approved', member: data, deadline: start + Math.min(remaining, 86400000) };
}

// Deduplicate the initial check, including single-use OAuth callbacks in Strict Mode.
let checking: Promise<Access> | undefined;
export function checkAccess() {
  return (checking ??= resolveAccess().finally(() => {
    checking = undefined;
  }));
}

export async function reportWorkbook(filters: unknown) {
  const session = await getSession();
  if (!session) throw new Error('Sign in again');
  const response = await request(session, '/academic/reports', filters);
  if (!response.ok) throw new Error('Export failed');
  return response.blob();
}
