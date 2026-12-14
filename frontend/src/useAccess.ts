import { useCallback, useEffect, useRef, useState } from 'react';
import { checkAccess, signOut, type Access } from './auth';

export function useAccess() {
  const [access, setAccess] = useState<Access>({ kind: 'checking' });
  const generation = useRef(0);
  const refresh = useCallback(async (fallback?: Access) => {
    const current = ++generation.current;
    try {
      const result = await checkAccess();
      if (current === generation.current)
        setAccess(result.kind === 'login' && !result.message && fallback ? fallback : result);
    } catch {
      if (current === generation.current) setAccess({ kind: 'unavailable' });
    }
  }, []);
  const logout = useCallback(async (expired = false) => {
    const current = ++generation.current;
    setAccess({ kind: 'checking' });
    try {
      await signOut();
      if (current === generation.current)
        setAccess({
          kind: 'login',
          message: expired ? 'Your 24-hour session ended. Please sign in again.' : undefined,
        });
    } catch {
      if (current === generation.current) setAccess({ kind: 'signout-failed' });
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      generation.current++;
    };
  }, [refresh]);

  useEffect(() => {
    if (access.kind !== 'approved' && access.kind !== 'pending') return;
    const deadline = access.kind === 'approved' ? access.deadline : undefined;
    const check = () => {
      if (deadline && Date.now() >= deadline) void logout(true);
      else if (!document.hidden) void refresh();
    };
    const timer = deadline
      ? window.setTimeout(() => void logout(true), Math.max(0, deadline - Date.now()))
      : undefined;
    const interval = window.setInterval(check, access.kind === 'pending' ? 30000 : 300000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, [access, refresh, logout]);
  return { access, refresh, logout, setAccess };
}
