'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../auth/auth-provider';
import { ListingApi } from './listing-api';
import { SellerBoundary } from './seller-boundary';
import { ListingForm } from './listing-form';
import { ListingError } from './listing-feedback';
import { SellerFormShell } from './seller-form-shell';

function SellForm() {
  const { client } = useAuth();
  const api = useMemo(() => new ListingApi(client), [client]);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const creating = useRef(false);
  return (
    <>
      <ListingError error={error} />
      <ListingForm
        api={api}
        disabled={busy}
        onError={setError}
        onSave={async (body) => {
          if (creating.current) return;
          creating.current = true;
          setBusy(true);
          setError(null);
          try {
            const result = await api.create(body);
            router.push(`/account/listings/${result.listing.id}`);
          } catch (failure) {
            setError(failure);
          } finally {
            setBusy(false);
            creating.current = false;
          }
        }}
      />
    </>
  );
}
export function SellScreen() {
  return (
    <SellerFormShell
      title="Продать автомобиль"
      description="Сохраните черновик, затем добавьте фотографии и отправьте объявление на проверку."
      asideLabel="Этапы продажи"
      aside={
        <>
          <h2>Как это работает</h2>
          <ol>
            <li>Заполните характеристики, цену и описание.</li>
            <li>Сохраните черновик.</li>
            <li>Добавьте готовое главное фото и отправьте на модерацию.</li>
          </ol>
          <p>Точные координаты и VIN остаются приватными.</p>
        </>
      }
    >
      <SellerBoundary>
        <SellForm />
      </SellerBoundary>
    </SellerFormShell>
  );
}
