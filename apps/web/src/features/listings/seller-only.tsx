'use client';

import type { ReactNode } from 'react';
import { useAuth } from '../auth/auth-provider';
import { isModerator } from '../administration/workspace-types';
import { ButtonLink } from '../../components/ui/button';
import { Container, PageHeader } from '../../components/ui/layout';

export function SellerOnly({
  children,
  route = false,
}: {
  children: ReactNode;
  route?: boolean;
}) {
  const { user, status } = useAuth();
  if (route && status === 'loading')
    return (
      <main id="main">
        <p role="status">Проверяем доступ…</p>
      </main>
    );
  if (!isModerator(user?.roles ?? [])) return children;
  if (!route) return null;
  return (
    <Container as="main" id="main" width="content">
      <PageHeader
        eyebrow="Кабинет модератора"
        title="Продажа недоступна"
        description="Модератор проверяет чужие объявления. Для продажи и управления своими предложениями используйте обычный аккаунт."
      />
      <ButtonLink href="/moderation">Перейти к модерации</ButtonLink>
    </Container>
  );
}
