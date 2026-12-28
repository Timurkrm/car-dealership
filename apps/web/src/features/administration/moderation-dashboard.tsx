'use client';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/auth-provider';
import { WorkspaceApi } from './workspace-api';
import { Card } from '../../components/ui/card';
import { PageHeader } from '../../components/ui/layout';
import { Button, ButtonLink } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { AccountLogout } from '../account/account-logout';
import type { CursorPage } from './workspace-types';

function queueSize(result: { items: unknown[]; page: CursorPage }) {
  return String(result.items.length) + (result.page.hasNextPage ? '+' : '');
}

export function ModerationDashboard() {
  const { client, user } = useAuth();
  const api = useMemo(() => new WorkspaceApi(client), [client]);
  const [revision, setRevision] = useState(0);
  const [counts, setCounts] = useState<string[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    void Promise.allSettled([
      api.listingQueue({ limit: '20' }, signal),
      api.reportQueue({ status: 'OPEN', limit: '20' }, signal),
    ]).then((results) => {
      if (!signal.aborted)
        setCounts(
          results.map((result) =>
            result.status === 'fulfilled' ? queueSize(result.value) : '—',
          ),
        );
    });
    return () => controller.abort();
  }, [api, revision]);
  return (
    <main id="main" className="workspace-page moderator-dashboard">
      <PageHeader
        eyebrow="Рабочий кабинет"
        title="Модерация"
        description={user?.displayName}
        actions={
          <Button
            variant="outline"
            loading={counts === null}
            onClick={() => {
              setCounts(null);
              setRevision((n) => n + 1);
            }}
          >
            Обновить
          </Button>
        }
      />
      <nav className="account-overview" aria-label="Разделы модерации">
        <Card
          variant="interactive"
          href="/moderation/listings"
          aria-label="Объявления на проверку"
        >
          <div className="moderator-count">
            <Icon name="check" />
            <span>В очереди</span>
            <strong>{counts?.[0] ?? '…'}</strong>
          </div>
          <h2>Объявления на проверку</h2>
          <p>
            Проверьте описание и фотографии автомобиля или запчасти. Одобрите
            публикацию или укажите причину отказа.
          </p>
        </Card>
        <Card
          variant="interactive"
          href="/moderation/reports"
          aria-label="Жалобы пользователей"
        >
          <div className="moderator-count">
            <Icon name="warning" />
            <span>Открыто</span>
            <strong>{counts?.[1] ?? '…'}</strong>
          </div>
          <h2>Жалобы пользователей</h2>
          <p>
            Рассмотрите обращения по объявлениям, сообщениям и профилям. При
            необходимости снимите объявление с публикации.
          </p>
        </Card>
      </nav>
      {counts?.includes('—') && (
        <p role="alert">Часть данных недоступна. Попробуйте обновить.</p>
      )}
      <div className="moderator-settings">
        <ButtonLink variant="ghost" href="/account/profile">
          Профиль
        </ButtonLink>
        <ButtonLink variant="ghost" href="/account/security">
          Безопасность
        </ButtonLink>
        <AccountLogout />
      </div>
    </main>
  );
}
