'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useAuth } from '../auth/auth-provider';
import { useRealtime } from '../realtime/realtime-provider';
import { MessagingClient } from '../messaging/messaging-client';
import { EngagementClient } from './engagement-client';

type Counts = { notifications: number | null; messages: number | null };
type UnreadState = Counts & { refresh: () => void };
const UnreadContext = createContext<UnreadState | null>(null);

/** One fetch owner serves Header and account navigation. */
export function UnreadCountsProvider({ children }: { children: ReactNode }) {
  const { client, status, user } = useAuth();
  const realtime = useRealtime();
  const api = useMemo(() => new EngagementClient(client), [client]);
  const messages = useMemo(() => new MessagingClient(client), [client]);
  const refreshRef = useRef<() => void>(() => undefined);
  const refresh = useCallback(() => refreshRef.current(), []);
  const identity = status === 'authenticated' ? user?.id : undefined;
  const [state, setState] = useState<{
    identity?: string;
    notifications: number | null;
    messages: number | null;
  }>({ notifications: null, messages: null });
  useEffect(() => {
    if (!identity) return;
    const controller = new AbortController();
    let running = false,
      pending = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      if (running) {
        pending = true;
        return;
      }
      running = true;
      const [notificationResult, messageResult] = await Promise.allSettled([
        api.unreadCount(controller.signal),
        messages.unread(controller.signal),
      ]);
      if (!controller.signal.aborted)
        setState({
          identity,
          notifications:
            notificationResult.status === 'fulfilled'
              ? notificationResult.value
              : null,
          messages:
            messageResult.status === 'fulfilled' ? messageResult.value : null,
        });
      running = false;
      if (pending && !controller.signal.aborted) {
        pending = false;
        schedule();
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void refresh();
      }, 100);
    };
    refreshRef.current = schedule;
    void refresh();
    const releases = [
      'notification:created',
      'notification:read',
      'notifications:read-all',
      'message:created',
      'conversation:read',
      'realtime:connected',
    ].map((event) => realtime.on(event, schedule));
    window.addEventListener('focus', schedule);
    return () => {
      controller.abort();
      refreshRef.current = () => undefined;
      clearTimeout(timer);
      releases.forEach((release) => release());
      window.removeEventListener('focus', schedule);
    };
  }, [api, messages, realtime, identity]);
  const counts =
    identity && state.identity === identity
      ? state
      : { notifications: null, messages: null };
  return (
    <UnreadContext.Provider value={{ ...counts, refresh }}>
      {children}
    </UnreadContext.Provider>
  );
}

export function useUnreadCounts(): UnreadState {
  const value = useContext(UnreadContext);
  if (!value) throw new Error('UnreadCountsProvider is required');
  return value;
}
