import type { MarketplaceOwner } from './listing-types';
import type { MediaList } from '../media/media-client';

/** Informative client-side checklist. The backend revalidates on submit. */
export function sellerReadiness(
  listing: MarketplaceOwner,
  media: MediaList | null,
) {
  const checks = [
    {
      label: 'Заголовок и описание',
      ready: Boolean(listing.title.trim() && listing.description?.trim()),
    },
    {
      label: 'Положительная цена',
      ready: /^[1-9][0-9]*$/.test(listing.price.amountMinor),
    },
    {
      label: 'Готовое главное фото',
      ready: Boolean(
        media?.items.some(
          (photo) =>
            photo.isPrimary && photo.status === 'READY' && photo.variants,
        ),
      ),
    },
    {
      label: 'Нет незавершённых загрузок',
      ready: Boolean(
        media &&
        media.items.every(
          (photo) =>
            !['PENDING', 'UPLOADED', 'PROCESSING'].includes(photo.status),
        ),
      ),
    },
  ];
  if (listing.type === 'VEHICLE')
    checks.push({
      label: 'Местоположение автомобиля',
      ready: Boolean(listing.location?.city && listing.location.exactPoint),
    });
  if (listing.type === 'PART')
    checks.push({
      label: 'Категория, количество и совместимость',
      ready: Boolean(
        listing.part.category.id &&
        listing.part.quantityAvailable > 0 &&
        (listing.part.fitmentMode === 'UNIVERSAL' ||
          listing.part.fitments.length > 0),
      ),
    });
  return checks;
}
