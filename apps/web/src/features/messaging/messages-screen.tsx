'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { EmptyState, ErrorState } from '../../components/ui/feedback';
import { LoadingState } from '../../components/ui/loading';
import { useAuth } from '../auth/auth-provider';
import { useRealtime } from '../realtime/realtime-provider';
import { MessagingClient } from './messaging-client';
import type { ConversationItem } from './messaging-client';
import { mergeConversationPages } from './message-state';

function ConversationRow({ item }: { item: ConversationItem }) {
  const category =
    item.listing.kind === 'VEHICLE'
      ? 'Автомобиль'
      : item.listing.kind === 'PART'
        ? 'Запчасть'
        : 'Объявление недоступно';
  return (
    <li>
      <Link
        prefetch={false}
        className="account-conversation-row"
        href={`/account/messages/${item.id}`}
      >
        <span className="account-conversation-row-head">
          <strong>{item.listing.title}</strong>
          <time dateTime={item.activityAt}>
            {new Date(item.activityAt).toLocaleDateString('ru-RU')}
          </time>
        </span>
        <span className="account-conversation-meta">
          {category} · {item.otherParticipant.displayName}
          {!item.canSend && <span> · Только чтение</span>}
        </span>
        <span className="account-conversation-preview">
          {item.lastMessage?.body ??
            (item.lastMessage ? 'Сообщение удалено' : 'Начните разговор')}
        </span>
        {item.unreadCount > 0 && (
          <span
            className="account-conversation-unread"
            aria-label={`Непрочитанных: ${item.unreadCount}`}
          >
            {item.unreadCount > 99 ? '99+' : item.unreadCount}
          </span>
        )}
      </Link>
    </li>
  );
}

export function MessagesScreen() {
  const { client } = useAuth();
  const api = useMemo(() => new MessagingClient(client), [client]);
  const realtime = useRealtime();
  const [items, setItems] = useState<ConversationItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const active = useRef<AbortController | null>(null);
  const loadingMore = useRef(false);
  const load = useCallback(
    async (next?: string) => {
      if (next && loadingMore.current) return;
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      loadingMore.current = Boolean(next);
      setLoading(true);
      setError(false);
      try {
        const page = await api.conversations(next, controller.signal);
        if (controller.signal.aborted) return;
        setItems((current) =>
          next
            ? mergeConversationPages(current, page.items)
            : mergeConversationPages(page.items, current),
        );
        setCursor(page.page.nextCursor);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (active.current === controller) {
          active.current = null;
          loadingMore.current = false;
          setLoading(false);
        }
      }
    },
    [api],
  );
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    const refresh = () => void load();
    const releases = [
      'message:created',
      'conversation:updated',
      'conversation:read',
      'realtime:connected',
    ].map((event) => realtime.on(event, refresh));
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      active.current?.abort();
      releases.forEach((release) => release());
      window.removeEventListener('focus', refresh);
    };
  }, [load, realtime]);
  if (loading && !items.length)
    return <LoadingState label="Загружаем диалоги…" />;
  return (
    <section className="account-messages" aria-label="Список диалогов">
      {error && (
        <ErrorState
          description="Диалоги временно недоступны. Уже загруженные переписки остаются на экране."
          onRetry={() => void load()}
        />
      )}
      {!error && !items.length && (
        <EmptyState
          title="Диалогов пока нет"
          description="Переписки появятся здесь после обращения к продавцу по объявлению."
        />
      )}
      {items.length > 0 && (
        <ul className="account-conversation-list">
          {items.map((item) => (
            <ConversationRow key={item.id} item={item} />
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
