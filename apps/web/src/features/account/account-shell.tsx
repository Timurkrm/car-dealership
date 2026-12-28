import type { ReactNode } from 'react';
import { Container, PageHeader } from '../../components/ui/layout';
import { EngagementBoundary } from '../engagement/engagement-boundary';
import { AccountNavigation } from './account-navigation';

export function AccountShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Container as="main" id="main" width="content" className="account-page">
      <PageHeader
        eyebrow="Личный кабинет"
        title={title}
        description={description}
      />
      <div className="account-workspace">
        <aside className="account-sidebar" aria-label="Навигация по аккаунту">
          <AccountNavigation />
        </aside>
        <div className="account-content">
          <EngagementBoundary>{children}</EngagementBoundary>
        </div>
      </div>
    </Container>
  );
}
