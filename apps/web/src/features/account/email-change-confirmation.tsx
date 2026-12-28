'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '../auth/auth-provider';
import { AuthApiError } from '../auth/auth-client';
import { Button } from '../../components/ui/button';
import { Alert } from '../../components/ui/feedback';
import { LoadingState } from '../../components/ui/loading';

export function EmailChangeConfirmation() {
  const { client } = useAuth();
  const [token, setToken] = useState('');
  const [state, setState] = useState<
    'loading' | 'ready' | 'busy' | 'success' | 'expired' | 'invalid' | 'network'
  >('loading');
  useEffect(() => {
    const value =
      new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    window.history.replaceState(null, '', window.location.pathname);
    const timer = window.setTimeout(() => {
      setToken(value.length <= 1024 ? value : '');
      setState(value && value.length <= 1024 ? 'ready' : 'invalid');
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  if (state === 'loading') return <LoadingState label="Проверяем ссылку…" />;
  if (state === 'success')
    return (
      <Alert tone="success">
        Email изменён, остальные сеансы завершены.{' '}
        <Link href="/account/security">Вернуться к безопасности</Link>.
      </Alert>
    );
  return (
    <section className="settings-panel">
      <p>Подтвердите изменение email. Ссылка одноразовая.</p>
      <Button
        loading={state === 'busy'}
        disabled={
          !token ||
          state === 'busy' ||
          state === 'expired' ||
          state === 'invalid'
        }
        onClick={async () => {
          setState('busy');
          try {
            await client.post('email-change/confirm', { token });
            await client.reloadCurrentUser().catch(() => undefined);
            setToken('');
            setState('success');
          } catch (failure) {
            if (
              failure instanceof AuthApiError &&
              failure.code === 'EMAIL_CHANGE_TOKEN_EXPIRED'
            ) {
              setToken('');
              setState('expired');
            } else if (
              failure instanceof AuthApiError &&
              failure.status < 500
            ) {
              setToken('');
              setState('invalid');
            } else {
              setState('network');
            }
          }
        }}
      >
        Подтвердить новый email
      </Button>
      {state === 'expired' && (
        <Alert tone="error">
          Срок действия ссылки истёк. Запросите новую в разделе безопасности.
        </Alert>
      )}
      {state === 'invalid' && (
        <Alert tone="error">
          Ссылка недействительна, уже использована или новый email занят.
        </Alert>
      )}
      {state === 'network' && (
        <Alert tone="error">
          Не удалось связаться с сервером. Повторите подтверждение.
        </Alert>
      )}
    </section>
  );
}
