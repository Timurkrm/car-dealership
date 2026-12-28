import type { ReactNode } from 'react';
import { SellerOnly } from '../../../features/listings/seller-only';

export default function Layout({ children }: { children: ReactNode }) {
  return <SellerOnly route>{children}</SellerOnly>;
}
