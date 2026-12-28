'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Alert, EmptyState, ErrorState } from '../../components/ui/feedback';
import { Textarea } from '../../components/ui/field';
import { LoadingState } from '../../components/ui/loading';
import { AuthApiError } from '../auth/auth-client';
import { useAuth } from '../auth/auth-provider';
import { useUnreadCounts } from '../engagement/use-unread-counts';
import { useRealtime } from '../realtime/realtime-provider';
import { MessagingClient, parseMessage } from './messaging-client';
import type { ConversationDetail } from './messaging-client';
import { mergeMessages } from './message-state';
import type { DisplayMessage } from './message-state';

function sendErrorText(error: unknown): string {
  if (error instanceof AuthApiError) {
    if (error.status === 401) return 'Сеанс завершён. Войдите снова.';
    if (error.status === 403 || error.code === 'CONVERSATION_READ_ONLY')
      return 'Отправка в этой переписке недоступна.';
    if (error.status === 429)
      return 'Слишком много сообщений. Подождите немного.';
    if (error.status === 400) return 'Проверьте текст сообщения.';
  }
  return 'Не удалось отправить сообщение. Проверьте соединение и повторите.';
}

function MessageBubble({
  message,
  own,
  busy,
  onRetry,
  onReport,
}: {
  message: DisplayMessage;
  own: boolean;
  busy: boolean;
  onRetry: (message: DisplayMessage) => void;
  onReport: (id: string) => void;
}) {
  return (
    <li
      className={
        own ? 'account-message account-message--own' : 'account-message'
      }
    >
      <div className="account-message-bubble">
        <p>{message.body ?? 'Сообщение удалено'}</p>
        <span className="account-message-meta">
          <time dateTime={message.createdAt}>
            {new Date(message.createdAt).toLocaleString('ru-RU')}
          </time>
          {message.delivery === 'sending' && <span> · Отправляется</span>}
          {message.delivery === 'failed' && <span> · Не отправлено</span>}
        </span>
      </div>
      {message.delivery === 'failed' && (
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => onRetry(message)}
        >
          Повторить отправку
        </Button>
      )}
      {!own && !message.delivery && (
        <Button variant="ghost" size="sm" onClick={() => onReport(message.id)}>
          Пожаловаться
        </Button>
      )}
    </li>
  );
}

export function ConversationScreen({ id }: { id: string }) {
  const { client, user } = useAuth();
  const api = useMemo(() => new MessagingClient(client), [client]);
  const realtime = useRealtime();
  const { refresh: refreshUnread } = useUnreadCounts();
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState('');
  const [reportStatus, setReportStatus] = useState('');
  const [newMessageNotice, setNewMessageNotice] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [connected, setConnected] = useState(realtime.isConnected());
  const listRef = useRef<HTMLOListElement>(null);
  const stickToBottom = useRef(true);
  const requestRef = useRef<AbortController | null>(null);
  const olderRef = useRef<AbortController | null>(null);
  const sending = useRef(false);
  const lastRead = useRef<string | null>(null);

  const scrollToBottom = useCallback(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    stickToBottom.current = true;
    setNewMessageNotice(false);
  }, []);

  const reconcile = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const [nextDetail, page] = await Promise.all([
        api.detail(id, controller.signal),
        api.history(id, undefined, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setDetail(nextDetail);
      setMessages((current) => mergeMessages(current, page.items));
      setCursor((current) => current ?? page.page.nextCursor);
      setError(false);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }, [api, id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void reconcile(), 0);
    const subscribe = () =>
      void realtime
        .command('conversation:subscribe', { conversationId: id })
        .catch(() => undefined);
    subscribe();
    const onMessage = (payload?: unknown) => {
      try {
        const message = parseMessage(payload);
        if (message.conversationId !== id) return;
        setMessages((current) => mergeMessages(current, [message]));
        if (message.senderId !== user?.id) {
          setAnnouncement('Новое сообщение');
          if (!stickToBottom.current) setNewMessageNotice(true);
        }
      } catch {
        // HTTP reconciliation remains authoritative for malformed transport data.
      }
    };
    const offMessage = realtime.on('message:created', onMessage);
    const offUpdated = realtime.on(
      'conversation:updated',
      (payload?: unknown) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'conversationId' in payload &&
          payload.conversationId === id
        )
          void reconcile();
      },
    );
    const offConnected = realtime.on('realtime:connected', () => {
      setConnected(true);
      subscribe();
      void reconcile();
    });
    const offDisconnected = realtime.on('realtime:disconnected', () =>
      setConnected(false),
    );
    const focus = () => void reconcile();
    window.addEventListener('focus', focus);
    return () => {
      window.clearTimeout(timer);
      requestRef.current?.abort();
      olderRef.current?.abort();
      offMessage();
      offUpdated();
      offConnected();
      offDisconnected();
      window.removeEventListener('focus', focus);
      void realtime
        .command('conversation:unsubscribe', { conversationId: id })
        .catch(() => undefined);
    };
  }, [id, realtime, reconcile, user?.id]);

  const markVisibleRead = useCallback(() => {
    const list = listRef.current;
    if (
      !list ||
      !stickToBottom.current ||
      document.visibilityState !== 'visible'
    )
      return;
    const rectangle = list.getBoundingClientRect();
    if (rectangle.bottom <= 0 || rectangle.top >= window.innerHeight) return;
    const newest = [...messages]
      .reverse()
      .find((message) => message.senderId !== user?.id && !message.delivery);
    if (!newest || newest.id === lastRead.current) return;
    lastRead.current = newest.id;
    void api.markRead(id, newest.id).then(
      () => refreshUnread(),
      () => {
        if (lastRead.current === newest.id) lastRead.current = null;
      },
    );
  }, [api, id, messages, refreshUnread, user?.id]);

  useEffect(() => {
    if (!loading && stickToBottom.current) {
      const frame = requestAnimationFrame(() => {
        scrollToBottom();
        markVisibleRead();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [loading, markVisibleRead, scrollToBottom]);
  useEffect(() => {
    const visible = () => markVisibleRead();
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, [markVisibleRead]);

  async function loadOlder() {
    if (!cursor || olderBusy) return;
    const list = listRef.current;
    const beforeHeight = list?.scrollHeight ?? 0;
    const beforeTop = list?.scrollTop ?? 0;
    stickToBottom.current = false;
    const controller = new AbortController();
    olderRef.current = controller;
    setOlderBusy(true);
    setOlderError(false);
    try {
      const page = await api.history(id, cursor, controller.signal);
      if (controller.signal.aborted) return;
      setMessages((current) => mergeMessages(page.items, current));
      setCursor(page.page.nextCursor);
      requestAnimationFrame(() => {
        if (list) list.scrollTop = beforeTop + list.scrollHeight - beforeHeight;
      });
    } catch {
      if (!controller.signal.aborted) setOlderError(true);
    } finally {
      if (!controller.signal.aborted) setOlderBusy(false);
    }
  }

  async function deliver(draft: DisplayMessage) {
    if (!detail?.canSend || sending.current) return;
    sending.current = true;
    setSendBusy(true);
    setSendError('');
    setMessages((current) =>
      current.map((row) =>
        row.id === draft.id ? { ...row, delivery: 'sending' } : row,
      ),
    );
    try {
      const persisted = await api.send(
        id,
        draft.clientMessageId,
        draft.body ?? '',
      );
      setMessages((current) => mergeMessages(current, [persisted]));
    } catch (failure) {
      setSendError(sendErrorText(failure));
      if (
        failure instanceof AuthApiError &&
        (failure.status === 403 || failure.code === 'CONVERSATION_READ_ONLY')
      )
        setDetail((current) =>
          current ? { ...current, canSend: false } : current,
        );
      setMessages((current) =>
        current.map((row) =>
          row.id === draft.id && row.delivery === 'sending'
            ? { ...row, delivery: 'failed' }
            : row,
        ),
      );
    } finally {
      sending.current = false;
      setSendBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail?.canSend || sending.current) return;
    const value = body.trim();
    if (!value || Array.from(value).length > 8000) return;
    const clientMessageId = crypto.randomUUID();
    const draft: DisplayMessage = {
      id: clientMessageId,
      conversationId: id,
      senderId: user?.id ?? clientMessageId,
      clientMessageId,
      body: value,
      createdAt: new Date().toISOString(),
      editedAt: null,
      deletedAt: null,
      delivery: 'sending',
    };
    stickToBottom.current = true;
    setMessages((current) => mergeMessages(current, [draft]));
    setBody('');
    void deliver(draft);
  }

  function composerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      event.keyCode !== 229
    ) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  const other = detail?.participants.find((person) => person.id !== user?.id);
  const listing = detail?.listing;
  const listingHref =
    listing?.kind === 'PART'
      ? `/parts/${listing.listingId}`
      : listing?.kind === 'VEHICLE'
        ? `/listings/${listing.listingId}`
        : null;
  if (loading && !detail) return <LoadingState label="Загружаем переписку…" />;
  if (error && !detail)
    return (
      <ErrorState
        description="Не удалось открыть переписку. Проверьте соединение и повторите."
        onRetry={() => void reconcile()}
      />
    );
  return (
    <section className="account-conversation" aria-label="Переписка">
      <Link
        prefetch={false}
        href="/account/messages"
        className="account-back-link"
      >
        ← Все диалоги
      </Link>
      <header className="account-conversation-header">
        <div>
          <p className="ui-metadata">
            {listing?.kind === 'PART'
              ? 'Запчасть'
              : listing?.kind === 'VEHICLE'
                ? 'Автомобиль'
                : 'Объявление недоступно'}
            {other ? ` · ${other.displayName}` : ''}
          </p>
          <h2>{listing?.title ?? 'Диалог'}</h2>
          {listingHref && (
            <Link prefetch={false} href={listingHref}>
              Открыть объявление
            </Link>
          )}
        </div>
        {!connected && (
          <span className="account-realtime-status">
            Связь восстанавливается · история доступна через сервер
          </span>
        )}
      </header>
      {error && detail && (
        <ErrorState
          description="Не удалось обновить историю. Уже загруженные сообщения сохранены."
          onRetry={() => void reconcile()}
        />
      )}
      {!detail?.canSend && (
        <Alert tone="info">
          Переписка доступна только для чтения. История сообщений сохранена.
        </Alert>
      )}
      {cursor && (
        <div className="account-list-controls">
          <Button
            variant="outline"
            loading={olderBusy}
            onClick={() => void loadOlder()}
          >
            Загрузить предыдущие
          </Button>
        </div>
      )}
      {olderError && (
        <ErrorState
          description="Не удалось загрузить предыдущие сообщения."
          onRetry={() => void loadOlder()}
        />
      )}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {messages.length === 0 && !error && (
        <EmptyState
          title="Сообщений пока нет"
          description="Начните переписку по этому объявлению."
        />
      )}
      <ol
        ref={listRef}
        className="account-message-timeline"
        aria-label="История сообщений"
        onScroll={(event) => {
          const list = event.currentTarget;
          stickToBottom.current =
            list.scrollHeight - list.scrollTop - list.clientHeight < 80;
          if (stickToBottom.current) {
            setNewMessageNotice(false);
            markVisibleRead();
          }
        }}
      >
        {messages.map((message) => (
          <MessageBubble
            key={message.id}
            message={message}
            own={message.senderId === user?.id}
            busy={sendBusy || !detail?.canSend}
            onRetry={(row) => void deliver(row)}
            onReport={(messageId) => {
              setReportStatus('');
              void api.report(messageId).then(
                () => setReportStatus('Жалоба отправлена.'),
                () => setReportStatus('Не удалось отправить жалобу.'),
              );
            }}
          />
        ))}
      </ol>
      {newMessageNotice && (
        <Button
          variant="outline"
          onClick={() => {
            scrollToBottom();
            markVisibleRead();
          }}
        >
          Новые сообщения
        </Button>
      )}
      {reportStatus && <p role="status">{reportStatus}</p>}
      {sendError && <Alert tone="error">{sendError}</Alert>}
      <form className="account-message-composer" onSubmit={submit}>
        <Textarea
          id="message-body"
          label="Сообщение"
          value={body}
          rows={3}
          maxLength={8000}
          disabled={!detail?.canSend || sendBusy}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={composerKeyDown}
          hint="Enter — отправить, Shift+Enter — новая строка."
        />
        <Button
          type="submit"
          loading={sendBusy}
          disabled={!detail?.canSend || !body.trim()}
        >
          Отправить
        </Button>
      </form>
    </section>
  );
}
