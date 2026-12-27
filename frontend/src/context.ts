import { createContext, useContext } from 'react';
import type { Page, Store, User } from './domain';
export interface CampusContextValue {
  store: Store;
  user: User;
  commit: (path: string, body: unknown) => Promise<boolean>;
  refresh: () => Promise<void>;
  navigate: (page: Page) => void;
  toast: (message: string) => void;
}
export const CampusContext = createContext<CampusContextValue | null>(null);
export function useCampus() {
  const value = useContext(CampusContext);
  if (!value) throw new Error('Campus provider missing');
  return value;
}
