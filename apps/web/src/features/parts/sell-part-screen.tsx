'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../auth/auth-provider';
import { ListingApi } from '../listings/listing-api';
import { SellerBoundary } from '../listings/seller-boundary';
import { ListingError } from '../listings/listing-feedback';
import { PartApi } from './part-api';
import { PartForm } from './part-form';
import { SellerFormShell } from '../listings/seller-form-shell';
function SellPartForm() {
  const { client } = useAuth();
  const api = useMemo(() => new PartApi(client), [client]);
  const vehicles = useMemo(() => new ListingApi(client), [client]);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const creating = useRef(false);
  return (
    <>
      <ListingError error={error} />
      <PartForm
        api={api}
        vehicleApi={vehicles}
        disabled={busy}
        onError={setError}
        onSave={async (body) => {
          if (creating.current) return;
          creating.current = true;
          setBusy(true);
          setError(null);
          try {
            const result = await api.create(body);
            router.push('/account/listings/' + result.listing.id);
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
export function SellPartScreen() {
  return (
    <SellerFormShell
      title="Продать запчасть"
      description="Укажите деталь и совместимость. После сохранения добавьте фото и отправьте на проверку."
      asideLabel="Этапы продажи"
      aside={
        <>
          <h2>Как это работает</h2>
          <ol>
            <li>Выберите категорию и опишите деталь.</li>
            <li>Укажите универсальность или совместимые автомобили.</li>
            <li>Сохраните черновик и добавьте готовое главное фото.</li>
          </ol>
          <p>
            Совместимость указывает продавец. Цена действует за одну единицу.
          </p>
        </>
      }
    >
      <SellerBoundary>
        <SellPartForm />
      </SellerBoundary>
    </SellerFormShell>
  );
}
