'use client';
import Link from 'next/link';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { ConfirmationDialog } from '../../components/ui/dialog';
import { useAuth } from '../auth/auth-provider';
import { ListingApi } from './listing-api';
import { useListingResource } from './listing-resource';
import { ListingError } from './listing-feedback';
import { ListingForm } from './listing-form';
import { decimalFromMinor, isVersionConflict } from './listing-form-model';
import { ListingDescription, VehicleDetails } from './listing-summary';
import { SellerBoundary } from './seller-boundary';
import { SellerFormShell } from './seller-form-shell';
import { STATUS_LABELS } from './listing-types';
import type { OwnerResult } from './listing-types';
import { sellerReadiness } from './seller-readiness';
import { PartApi } from '../parts/part-api';
import { PartForm } from '../parts/part-form';
import { PartDetails } from '../parts/part-details';
import { MediaEditor } from '../media/media-editor';
import type { MediaList } from '../media/media-client';

function OwnerDetail({ id }: { id: string }) {
  const { client } = useAuth();
  const api = useMemo(() => new ListingApi(client), [client]);
  const partApi = useMemo(() => new PartApi(client), [client]);
  const [reload, setReload] = useState(0);
  const [replacement, setReplacement] = useState<OwnerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState('');
  const [conflict, setConflict] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [media, setMedia] = useState<MediaList | null>(null);
  const [confirmReload, setConfirmReload] = useState(false);
  const writing = useRef(false);
  const mediaChanged = useCallback(
    (next: MediaList | null) => setMedia(next),
    [],
  );
  const resource = useListingResource(
    useCallback(
      (signal: AbortSignal) => {
        void reload;
        return api.ownDetail(id, signal);
      },
      [api, id, reload],
    ),
  );
  const result = replacement ?? resource.value;
  const moderation = useListingResource(
    useCallback(
      (signal: AbortSignal) =>
        result?.listing.status === 'REJECTED'
          ? api.moderationResult(id, signal)
          : Promise.resolve(null),
      [api, id, result?.listing.status],
    ),
  );
  async function write(work: () => Promise<OwnerResult>, message: string) {
    if (writing.current || conflict) return;
    writing.current = true;
    setBusy(true);
    setError(null);
    setSuccess('');
    try {
      setReplacement(await work());
      setDirty(false);
      setSuccess(message);
    } catch (failure) {
      setError(failure);
      if (isVersionConflict(failure)) setConflict(true);
    } finally {
      setBusy(false);
      writing.current = false;
    }
  }
  function reloadLatest() {
    setReplacement(null);
    setError(null);
    setSuccess('');
    setConflict(false);
    setDirty(false);
    setMedia(null);
    setConfirmReload(false);
    setReload((value) => value + 1);
  }
  if (resource.loading && !replacement)
    return (
      <SellerFormShell
        title="Управление объявлением"
        description="Загружаем данные…"
      >
        <p role="status">Загружаем объявление…</p>
      </SellerFormShell>
    );
  if (!result)
    return (
      <SellerFormShell
        title="Управление объявлением"
        description="Проверьте доступность объявления."
      >
        <ListingError error={resource.error} />
        <Button onClick={() => setReload((value) => value + 1)}>
          Повторить
        </Button>
      </SellerFormShell>
    );
  const { listing, etag } = result;
  const editable = listing.status === 'DRAFT' || listing.status === 'REJECTED';
  const checks = sellerReadiness(listing, media);
  const ready = checks.every((check) => check.ready);
  return (
    <SellerFormShell
      title={listing.title || 'Управление объявлением'}
      description={
        <>
          <Link href="/account/listings">Мои объявления</Link> ·{' '}
          {listing.type === 'VEHICLE' ? 'Автомобиль' : 'Запчасть'} ·{' '}
          {decimalFromMinor(listing.price.amountMinor, listing.price.currency)}{' '}
          {listing.price.currency}
        </>
      }
      status={listing.status}
      aside={
        <>
          <h2>Состояние объявления</h2>
          <p>{STATUS_LABELS[listing.status]}</p>
          {editable ? (
            <>
              <p>Перед отправкой сохраните изменения и проверьте готовность:</p>
              <ul className="seller-readiness">
                {checks.map((check) => (
                  <li key={check.label} data-ready={check.ready}>
                    {check.ready ? '✓' : '○'} {check.label}
                  </li>
                ))}
              </ul>
              {dirty && <p role="status">Есть несохранённые изменения.</p>}
              <Button
                disabled={busy || conflict || dirty || !ready}
                onClick={() =>
                  void write(
                    () => api.action(id, etag, 'submit'),
                    'Объявление отправлено на модерацию.',
                  )
                }
              >
                Отправить на модерацию
              </Button>
              <p>Итоговую проверку всегда выполняет сервер.</p>
            </>
          ) : (
            <p>Редактирование в этом статусе недоступно.</p>
          )}
        </>
      }
    >
      <ListingError error={error} />
      {success && (
        <p role="status" className="seller-feedback">
          {success}
        </p>
      )}
      {listing.status === 'REJECTED' && (
        <div className="seller-feedback">
          <strong>Объявление отклонено.</strong>
          {moderation.value?.message ? (
            <p>{moderation.value.message}</p>
          ) : (
            <p>Проверьте данные и фотографии перед повторной отправкой.</p>
          )}
        </div>
      )}
      {conflict && (
        <div role="alert" className="seller-feedback">
          <strong>Данные изменились в другой вкладке.</strong> Ваши
          несохранённые поля пока остались на экране. Скопируйте нужный текст,
          затем загрузите актуальную версию. Повторное сохранение со старой
          версией недоступно.
        </div>
      )}
      <div className="seller-form-actions">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            dirty || conflict ? setConfirmReload(true) : reloadLatest()
          }
        >
          Обновить данные
        </Button>
        {dirty && <span>Обновление удалит несохранённые изменения.</span>}
      </div>
      {editable && listing.type === 'PART' ? (
        <PartForm
          key={etag}
          api={partApi}
          vehicleApi={api}
          initial={listing}
          disabled={busy || conflict}
          onError={setError}
          onDirtyChange={setDirty}
          onSave={(body) =>
            write(() => partApi.update(id, etag, body), 'Изменения сохранены.')
          }
        />
      ) : editable && listing.type === 'VEHICLE' ? (
        <ListingForm
          key={etag}
          api={api}
          initial={listing}
          disabled={busy || conflict}
          onError={setError}
          onDirtyChange={setDirty}
          onSave={(body) =>
            write(() => api.update(id, etag, body), 'Изменения сохранены.')
          }
        />
      ) : (
        <section className="seller-section">
          <h2>Данные объявления</h2>
          {listing.type === 'VEHICLE' ? (
            <VehicleDetails vehicle={listing.vehicle} />
          ) : (
            <PartDetails part={listing.part} />
          )}
          <ListingDescription description={listing.description} />
          {listing.type === 'VEHICLE' && (
            <p>VIN (только для вас): {listing.vehicle.vin ?? 'Не указан'}</p>
          )}
          {listing.location && (
            <p>
              Точное местоположение (только для вас):{' '}
              {listing.location.exactPoint.latitude},{' '}
              {listing.location.exactPoint.longitude}
            </p>
          )}
        </section>
      )}
      <MediaEditor
        listingId={id}
        editable={editable && !busy && !conflict}
        onDataChange={mediaChanged}
      />
      <section className="seller-section" aria-label="Действия с объявлением">
        <h2>Действия</h2>
        <div className="auth-actions">
          {editable && (
            <Button
              disabled={busy || conflict || dirty || !ready}
              onClick={() =>
                void write(
                  () => api.action(id, etag, 'submit'),
                  'Объявление отправлено на модерацию.',
                )
              }
            >
              Отправить на модерацию
            </Button>
          )}
          {listing.status === 'PUBLISHED' && (
            <Button
              variant="outline"
              disabled={busy || conflict}
              onClick={() => {
                if (
                  window.confirm(
                    'Закрыть объявление как проданное? Для запчасти остаток станет нулём.',
                  )
                )
                  void write(
                    () => api.action(id, etag, 'mark-sold'),
                    'Объявление отмечено как проданное.',
                  );
              }}
            >
              Отметить как проданное
            </Button>
          )}
          {listing.status !== 'ARCHIVED' && (
            <Button
              variant="outline"
              disabled={busy || conflict}
              onClick={() => {
                if (window.confirm('Снять объявление и переместить в архив?'))
                  void write(
                    () => api.action(id, etag, 'archive'),
                    'Объявление архивировано.',
                  );
              }}
            >
              Архивировать
            </Button>
          )}
        </div>
        {(listing.status === 'PUBLISHED' || listing.status === 'SOLD') && (
          <p>
            <Link
              href={`${listing.type === 'PART' ? '/parts' : '/listings'}/${listing.id}`}
            >
              Открыть публичную страницу
            </Link>
          </p>
        )}
      </section>
      <ConfirmationDialog
        open={confirmReload}
        onClose={() => setConfirmReload(false)}
        onConfirm={reloadLatest}
        title="Обновить данные объявления?"
        description="Несохранённые изменения формы будут потеряны. Если возник конфликт версий, сначала скопируйте нужный текст."
        confirmLabel="Обновить данные"
      />
    </SellerFormShell>
  );
}
export function SellerDetailScreen({ id }: { id: string }) {
  const { status } = useAuth();
  const content = (
    <SellerBoundary>
      <OwnerDetail key={id} id={id} />
    </SellerBoundary>
  );
  return status === 'authenticated' ? (
    content
  ) : (
    <SellerFormShell
      title="Управление объявлением"
      description="Войдите, чтобы открыть своё объявление."
    >
      {content}
    </SellerFormShell>
  );
}
