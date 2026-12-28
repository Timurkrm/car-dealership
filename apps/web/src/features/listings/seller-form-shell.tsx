import type { ReactNode } from 'react';
import { Container, PageHeader, Section } from '../../components/ui/layout';
import { ListingStatusBadge } from './listing-status-badge';
import type { ListingStatus } from './listing-types';

export function SellerFormShell({
  title,
  description,
  status,
  children,
  aside,
  asideLabel = 'Состояние объявления',
}: {
  title: string;
  description: ReactNode;
  status?: ListingStatus;
  children: ReactNode;
  aside?: ReactNode;
  asideLabel?: string;
}) {
  return (
    <Container as="main" id="main" width="content" className="seller-page">
      <PageHeader
        eyebrow="Продажа"
        title={title}
        description={description}
        actions={status ? <ListingStatusBadge status={status} /> : undefined}
      />
      <div className="seller-layout">
        {aside && (
          <Section className="seller-aside" aria-label={asideLabel}>
            {aside}
          </Section>
        )}
        <div className="seller-content">{children}</div>
      </div>
    </Container>
  );
}
