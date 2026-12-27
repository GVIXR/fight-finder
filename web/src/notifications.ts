import { createContext, useEffect, useState } from 'react';
import { api } from './api';

export interface Notification {
  id: number;
  type: string;
  payload: Record<string, string | number | undefined>;
  read: boolean;
  createdAt: string;
}

export const UnreadContext = createContext(0);

const POLL_MS = 30_000;

/** Unread notifications: refreshed on navigation, every 30 s and when the app returns to the front. */
export function useUnreadCount(signedIn: boolean, pathname: string): number {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!signedIn) {
      setUnread(0);
      return;
    }
    let current = true;
    const load = () => {
      if (document.hidden) return;
      api.get<{ unread: number }>('/notifications').then((d) => current && setUnread(d.unread)).catch(() => {});
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener('visibilitychange', load);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [signedIn, pathname]);
  return pathname === '/notifications' ? 0 : unread;
}
