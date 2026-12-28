'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, ButtonLink } from '../../components/ui/button';
import { Badge } from '../../components/ui/badge';
import { EmptyState, ErrorState } from '../../components/ui/feedback';
import { Switch } from '../../components/ui/field';
import { LoadingState } from '../../components/ui/loading';
import { isModerator } from '../administration/workspace-types';
import { useAuth } from '../auth/auth-provider';
import { useRealtime } from '../realtime/realtime-provider';
import { EngagementClient } from './engagement-client';
import { useUnreadCounts } from './use-unread-counts';
import type { NotificationItem } from './engagement-client';
import { notificationPresentation } from './notification-presentation';

function NotificationRow({
  item,
  busy,
  onRead,
}: {
  item: NotificationItem;
  busy: boolean;
  onRead: (id: string) => void;
}) {
  const { user } = useAuth();
  const view = notificationPresentation(item);
  return (
    <li
      className={
        item.readAt
          ? 'account-notification'
          : 'account-notification account-notification--unread'
      }
    >
      <div className="account-notification-main">
        <div className="account-notification-heading">
          <h2>{view.title}</h2>
          {!item.readAt && <Badge tone="info">Новое</Badge>}
        </div>
        <p>{view.description}</p>
        <time dateTime={item.createdAt}>
          {new Date(item.createdAt).toLocaleString('ru-RU')}
        </time>
      </div>
      <div className="account-notification-actions">
        {view.href &&
          !(
            item.type === 'MODERATION_RESULT' && isModerator(user?.roles ?? [])
          ) && (
            <Link
              prefetch={false}
              href={view.href}
              onClick={() => {
                if (!item.readAt) onRead(item.id);
              }}
            >
              {view.action}
            </Link>
          )}
        {!item.readAt && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => onRead(item.id)}
          >
            Отметить прочитанным
          </Button>
        )}
      </div>
    </li>
  );
}

export function NotificationsScreen() {
  const { client } = useAuth();
  const api = useMemo(() => new EngagementClient(client), [client]);
  const realtime = useRealtime();
  const { refresh: refreshUnread } = useUnreadCounts();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const load = useCallback(
    async (next?: string) => {
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      setLoading(true);
      setError('');
      try {
        const page = await api.notifications(
          next,
          unreadOnly,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setItems((current) => {
          if (!next) return page.items;
          const existing = new Set(current.map((item) => item.id));
          return [
            ...current,
            ...page.items.filter((item) => !existing.has(item.id)),
          ];
        });
        setCursor(page.page.nextCursor);
      } catch {
        if (!controller.signal.aborted)
          setError('Не удалось загрузить уведомления.');
      } finally {
        if (request.current === controller) {
          request.current = null;
          setLoading(false);
        }
      }
    },
    [api, unreadOnly],
  );
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => {
      window.clearTimeout(timer);
      request.current?.abort();
    };
  }, [load]);
  useEffect(() => {
    const refresh = () => void load();
    const releases = [
      'notification:created',
      'notification:read',
      'notifications:read-all',
      'realtime:connected',
    ].map((event) => realtime.on(event, refresh));
    window.addEventListener('focus', refresh);
    return () => {
      releases.forEach((release) => release());
      window.removeEventListener('focus', refresh);
    };
  }, [load, realtime]);
  async function markRead(id: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.markRead(id);
      refreshUnread();
      await load();
    } catch {
      setError('Не удалось отметить уведомление прочитанным.');
    } finally {
      setBusy(false);
    }
  }
  async function markAllRead() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.markAllRead();
      refreshUnread();
      // The server cutoff is authoritative; never mark a newer row locally.
      await load();
    } catch {
      setError('Не удалось отметить уведомления прочитанными.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Список уведомлений">
      <div className="account-notification-toolbar">
        <Switch
          label="Только непрочитанные"
          checked={unreadOnly}
          onChange={(event) => {
            setItems([]);
            setCursor(null);
            setUnreadOnly(event.target.checked);
          }}
        />
        <Button
          variant="outline"
          disabled={busy || loading}
          onClick={() => void markAllRead()}
        >
          Отметить все прочитанными
        </Button>
        <ButtonLink variant="ghost" href="/account/notifications/settings">
          Настройки писем
        </ButtonLink>
      </div>
      {loading && !items.length && (
        <LoadingState label="Загружаем уведомления…" />
      )}
      {error && <ErrorState description={error} onRetry={() => void load()} />}
      {!loading && !error && items.length === 0 && (
        <EmptyState
          title={
            unreadOnly
              ? 'Нет непрочитанных уведомлений'
              : 'Уведомлений пока нет'
          }
          description="Здесь появятся события по вашим объявлениям, сообщениям и аккаунту."
        />
      )}
      {items.length > 0 && (
        <ul className="account-notification-list">
          {items.map((item) => (
            <NotificationRow
              key={item.id}
              item={item}
              busy={busy}
              onRead={(id) => void markRead(id)}
            />
          ))}
        </ul>
      )}
      {cursor && (
        <div className="account-list-controls">
          <Button
            variant="outline"
            loading={loading}
            onClick={() => void load(cursor)}
          >
            Показать ещё
          </Button>
        </div>
      )}
    </section>
  );
}
