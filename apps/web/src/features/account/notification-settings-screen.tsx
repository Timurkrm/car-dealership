'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Alert, ErrorState } from '../../components/ui/feedback';
import { Switch } from '../../components/ui/field';
import { LoadingState } from '../../components/ui/loading';
import { useAuth } from '../auth/auth-provider';
import { AccountClient } from './account-client';
import type { NotificationPreferences } from './account-client';

const options: {
  key: keyof Omit<NotificationPreferences, 'securityEmail'>;
  label: string;
  description: string;
}[] = [
  {
    key: 'messagesEmail',
    label: 'Новые сообщения',
    description: 'Письмо, когда вам написали по объявлению.',
  },
  {
    key: 'savedSearchesEmail',
    label: 'Сохранённые поиски',
    description: 'Письмо при появлении подходящего объявления.',
  },
  {
    key: 'favoritesEmail',
    label: 'Избранное',
    description: 'Письмо об изменении статуса избранного объявления.',
  },
  {
    key: 'moderationEmail',
    label: 'Модерация',
    description: 'Письмо с результатом проверки объявления.',
  },
];

export function NotificationSettingsScreen() {
  const { client } = useAuth();
  const api = useMemo(() => new AccountClient(client), [client]);
  const [value, setValue] = useState<NotificationPreferences | null>(null);
  const [saved, setSaved] = useState<NotificationPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError('');
      try {
        const preferences = await api.preferences(signal);
        if (signal?.aborted) return;
        setValue(preferences);
        setSaved(preferences);
      } catch {
        if (!signal?.aborted) setError('Не удалось загрузить настройки писем.');
      }
    },
    [api],
  );
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [load]);
  const dirty = Boolean(
    saved && value && options.some(({ key }) => saved[key] !== value[key]),
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value || submitting.current || !dirty) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const updated = await api.updatePreferences({
        messagesEmail: value.messagesEmail,
        savedSearchesEmail: value.savedSearchesEmail,
        favoritesEmail: value.favoritesEmail,
        moderationEmail: value.moderationEmail,
      });
      setValue(updated);
      setSaved(updated);
      setMessage('Настройки писем сохранены.');
    } catch {
      setError(
        'Не удалось сохранить настройки. Выбранные значения остались в форме — попробуйте ещё раз.',
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  if (!value && !error)
    return <LoadingState label="Загружаем настройки писем…" />;
  if (!value)
    return <ErrorState description={error} onRetry={() => void load()} />;
  return (
    <form
      className="settings-panel account-preferences"
      onSubmit={(event) => void submit(event)}
    >
      <h2>Письма о событиях</h2>
      <p>
        Эти настройки управляют только email. Уведомления внутри аккаунта
        продолжат появляться.
      </p>
      <fieldset disabled={busy}>
        <legend className="sr-only">Выбор писем о событиях</legend>
        {options.map((option) => (
          <div className="account-preference-row" key={option.key}>
            <div>
              <strong>{option.label}</strong>
              <p>{option.description}</p>
            </div>
            <Switch
              label={option.label}
              className="account-preference-switch"
              checked={value[option.key]}
              onChange={() => {
                setMessage('');
                setValue((current) =>
                  current
                    ? { ...current, [option.key]: !current[option.key] }
                    : current,
                );
              }}
            />
          </div>
        ))}
      </fieldset>
      <div className="account-mandatory-email">
        <strong>Письма безопасности</strong>
        <p>
          Подтверждение адреса, восстановление доступа и предупреждения об
          изменении аккаунта обязательны и не отключаются.
        </p>
      </div>
      {dirty && <p role="status">Есть несохранённые изменения.</p>}
      {message && <Alert tone="success">{message}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" loading={busy} disabled={!dirty}>
        Сохранить настройки
      </Button>
    </form>
  );
}
