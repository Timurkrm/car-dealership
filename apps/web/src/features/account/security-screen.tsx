'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../../components/ui/button';
import { ConfirmationDialog } from '../../components/ui/dialog';
import { Alert, EmptyState, ErrorState } from '../../components/ui/feedback';
import { Input } from '../../components/ui/field';
import { LoadingState } from '../../components/ui/loading';
import { useAuth } from '../auth/auth-provider';
import { AccountClient } from './account-client';
import type { AccountSession } from './account-client';

const date = (value: string) =>
  new Intl.DateTimeFormat('ru', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));

export function SecurityScreen() {
  const router = useRouter();
  const { client, user } = useAuth();
  const api = useMemo(() => new AccountClient(client), [client]);
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsBusy, setSessionsBusy] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [sessionsStatus, setSessionsStatus] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailStatus, setEmailStatus] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');
  const [showEmailPassword, setShowEmailPassword] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const [confirmation, setConfirmation] = useState<
    AccountSession | 'others' | null
  >(null);
  const confirmationTrigger = useRef<HTMLButtonElement>(null);
  const requestBusy = useRef(false);

  const loadSessions = useCallback(
    async (signal?: AbortSignal) => {
      setSessionsLoading(true);
      setSessionsError('');
      try {
        const rows = await api.sessions(signal);
        if (signal?.aborted) return;
        setSessions(rows);
      } catch {
        if (!signal?.aborted)
          setSessionsError('Не удалось загрузить активные сеансы.');
      } finally {
        if (!signal?.aborted) setSessionsLoading(false);
      }
    },
    [api],
  );
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => void loadSessions(controller.signal),
      0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadSessions]);

  async function requestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestBusy.current) return;
    requestBusy.current = true;
    setEmailBusy(true);
    setEmailError('');
    setEmailStatus('');
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      await api.requestEmailChange(
        String(values.get('newEmail')),
        String(values.get('currentPassword')),
      );
      form.reset();
      setEmailStatus(
        'Проверьте новый адрес: ссылка подтверждения отправлена. До подтверждения текущий email остаётся прежним.',
      );
    } catch {
      setEmailError(
        'Не удалось отправить подтверждение. Проверьте адрес и текущий пароль.',
      );
    } finally {
      requestBusy.current = false;
      setEmailBusy(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (requestBusy.current) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const next = String(values.get('newPassword'));
    setPasswordError('');
    setPasswordStatus('');
    if (next !== String(values.get('confirmPassword'))) {
      setPasswordError('Новые пароли не совпадают.');
      return;
    }
    requestBusy.current = true;
    setPasswordBusy(true);
    try {
      await client.changePassword(String(values.get('currentPassword')), next);
      form.reset();
      setPasswordStatus('Пароль изменён. Остальные сеансы завершены.');
      void loadSessions();
    } catch {
      setPasswordError(
        'Не удалось изменить пароль. Проверьте текущий пароль и требования к новому.',
      );
    } finally {
      requestBusy.current = false;
      setPasswordBusy(false);
    }
  }

  async function revoke(selected: AccountSession | 'others') {
    if (sessionsBusy) return;
    setSessionsBusy(true);
    setSessionsError('');
    setSessionsStatus('');
    try {
      if (selected === 'others') {
        await api.revokeOthers();
        await loadSessions();
        setSessionsStatus('Остальные сеансы завершены.');
      } else {
        await api.revokeSession(selected.id, selected.current);
        if (selected.current) {
          router.replace('/login');
          return;
        }
        await loadSessions();
        setSessionsStatus('Сеанс завершён.');
      }
    } catch {
      setSessionsError(
        'Не удалось завершить сеанс. Обновите список и повторите.',
      );
    } finally {
      setSessionsBusy(false);
    }
  }

  return (
    <div className="settings-stack account-security">
      <section
        className="settings-panel"
        aria-labelledby="account-email-heading"
      >
        <h2 id="account-email-heading">Адрес email</h2>
        <p>
          Новый адрес станет активным только после подтверждения по ссылке из
          письма.
        </p>
        <form
          className="auth-form"
          onSubmit={(event) => void requestEmailChange(event)}
        >
          <fieldset disabled={emailBusy || passwordBusy}>
            <Input
              label="Текущий email"
              type="email"
              value={user?.email ?? ''}
              readOnly
            />
            <Input
              label="Новый email"
              name="newEmail"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
            />
            <div className="account-secret-field">
              <Input
                label="Текущий пароль"
                name="currentPassword"
                type={showEmailPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                maxLength={256}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowEmailPassword((value) => !value)}
                aria-label={
                  showEmailPassword
                    ? 'Скрыть текущий пароль для смены email'
                    : 'Показать текущий пароль для смены email'
                }
              >
                {showEmailPassword ? 'Скрыть пароль' : 'Показать пароль'}
              </Button>
            </div>
            <Button type="submit" loading={emailBusy}>
              Отправить подтверждение
            </Button>
          </fieldset>
        </form>
        {emailStatus && <Alert tone="success">{emailStatus}</Alert>}
        {emailError && <Alert tone="error">{emailError}</Alert>}
      </section>

      <section
        className="settings-panel"
        aria-labelledby="account-password-heading"
      >
        <h2 id="account-password-heading">Пароль</h2>
        <p>
          Новый пароль: 15–128 символов. Дополнительные требования проверяет
          сервер.
        </p>
        <form
          className="auth-form"
          onSubmit={(event) => void changePassword(event)}
        >
          <fieldset disabled={passwordBusy || emailBusy}>
            <Input
              label="Текущий пароль"
              name="currentPassword"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="current-password"
              required
              maxLength={256}
            />
            <Input
              label="Новый пароль"
              name="newPassword"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={15}
              maxLength={128}
            />
            <Input
              label="Повторите новый пароль"
              name="confirmPassword"
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={15}
              maxLength={128}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowPasswords((value) => !value)}
              aria-label={showPasswords ? 'Скрыть пароли' : 'Показать пароли'}
            >
              {showPasswords ? 'Скрыть пароли' : 'Показать пароли'}
            </Button>
            <Button type="submit" loading={passwordBusy}>
              Сменить пароль
            </Button>
          </fieldset>
        </form>
        {passwordStatus && <Alert tone="success">{passwordStatus}</Alert>}
        {passwordError && <Alert tone="error">{passwordError}</Alert>}
      </section>

      <section
        className="settings-panel"
        aria-labelledby="account-sessions-heading"
      >
        <h2 id="account-sessions-heading">Активные сеансы</h2>
        <p>
          Список показывает только доступные даты активности. Мы не сохраняем
          для него историю IP или название устройства.
        </p>
        {sessionsLoading && !sessions.length && (
          <LoadingState label="Загружаем сеансы…" />
        )}
        {sessionsError && (
          <ErrorState
            description={sessionsError}
            onRetry={() => void loadSessions()}
          />
        )}
        {!sessionsLoading && !sessionsError && sessions.length === 0 && (
          <EmptyState
            title="Активных сеансов нет"
            description="Если вы только что вышли, войдите снова."
          />
        )}
        {sessions.length > 0 && (
          <>
            <ul className="session-list">
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className={session.current ? 'account-session-current' : ''}
                >
                  <div>
                    <strong>
                      {session.current ? 'Текущий сеанс' : 'Другой сеанс'}
                    </strong>
                    <span>
                      Последняя активность: {date(session.lastActivityAt)}
                    </span>
                    <span>Создан: {date(session.createdAt)}</span>
                    <span>Истекает: {date(session.expiresAt)}</span>
                  </div>
                  <Button
                    variant={session.current ? 'danger' : 'outline'}
                    disabled={sessionsBusy}
                    onClick={(event) => {
                      confirmationTrigger.current = event.currentTarget;
                      setConfirmation(session);
                    }}
                  >
                    Завершить сеанс
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              variant="outline"
              disabled={
                sessionsBusy || sessions.every((session) => session.current)
              }
              onClick={(event) => {
                confirmationTrigger.current = event.currentTarget;
                setConfirmation('others');
              }}
            >
              Завершить остальные сеансы
            </Button>
          </>
        )}
        {sessionsStatus && <Alert tone="success">{sessionsStatus}</Alert>}
      </section>
      <ConfirmationDialog
        returnFocusRef={confirmationTrigger}
        open={confirmation !== null}
        onClose={() => setConfirmation(null)}
        title={
          confirmation === 'others'
            ? 'Завершить все остальные сеансы?'
            : confirmation?.current
              ? 'Завершить текущий сеанс и выйти?'
              : 'Завершить этот сеанс?'
        }
        description="На устройствах с завершённым сеансом потребуется снова войти в аккаунт."
        confirmLabel="Завершить"
        onConfirm={() => {
          const selected = confirmation;
          if (!selected) return;
          setConfirmation(null);
          void revoke(selected);
        }}
      />
    </div>
  );
}
