import type {
  PublicListing,
  PublicPartListing,
} from '../src/features/listings/listing-types';
import type { Photo } from '../src/features/media/media-client';
import { partResult, vehicleResult, resultId } from './result-fixtures';
export function detailPhoto(index = 1): Photo {
  const variant = (kind: string) => ({
    url: `https://media.example.test/${index}/${kind}.webp`,
    width: 960,
    height: 640,
  });
  return {
    id: `11000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    status: 'READY',
    sortOrder: index,
    isPrimary: index === 1,
    failureCode: null,
    width: 960,
    height: 640,
    variants: {
      thumbnail: variant('thumbnail'),
      medium: variant('medium'),
      large: variant('large'),
    },
  };
}
export const vehicleDetail: PublicListing = {
  ...vehicleResult,
  status: 'PUBLISHED',
  soldAt: null,
  description: 'Строка 1\n<script>alert("xss")</script>',
  seller: {
    id: '40000000-0000-4000-8000-000000000001',
    displayName: 'Продавец',
  },
  media: [detailPhoto()],
  vehicle: {
    ...vehicleResult.vehicle,
    id: resultId,
    generation: null,
    enginePowerHp: null,
    engineDisplacementCc: null,
  },
};
export const partDetail: PublicPartListing = {
  ...partResult,
  status: 'PUBLISHED',
  soldAt: null,
  description: 'Запчасть по данным продавца',
  seller: vehicleDetail.seller,
  media: [],
  part: {
    ...partResult.part,
    condition: 'NEW',
    fitmentMode: 'VEHICLE_SPECIFIC',
    fitments: partResult.part.fitment.samples,
  },
};
