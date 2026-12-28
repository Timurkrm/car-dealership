import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { AuthClient } from '../src/features/auth/auth-client';
import { ListingApi } from '../src/features/listings/listing-api';
import { sellerReadiness } from '../src/features/listings/seller-readiness';
import type {
  OwnerListing,
  OwnerPartListing,
} from '../src/features/listings/listing-types';
import type { MediaList } from '../src/features/media/media-client';
import { categoryOptions } from '../src/features/parts/part-form';

const id = '20000000-0000-4000-8000-000000000001';
const base = {
  id,
  type: 'PART',
  title: 'Запчасть',
  description: 'Описание',
  price: { amountMinor: '125001', currency: 'EUR' },
  status: 'DRAFT',
  publishedAt: null,
  soldAt: null,
  version: 1,
  createdAt: '',
  updatedAt: '',
  submittedAt: null,
  archivedAt: null,
  location: null,
  part: {
    name: 'Деталь',
    category: { id, name: 'Категория', parentId: null },
    brand: null,
    condition: 'NEW',
    quantityAvailable: 2,
    manufacturerPartNumber: null,
    oemNumber: null,
    fitmentMode: 'UNIVERSAL',
    fitments: [],
  },
} as OwnerPartListing;
const media: MediaList = {
  items: [
    {
      id,
      status: 'READY',
      isPrimary: true,
      sortOrder: 0,
      failureCode: null,
      width: 800,
      height: 600,
      variants: {
        thumbnail: { url: 'https://example.test/t', width: 100, height: 75 },
        medium: { url: 'https://example.test/m', width: 400, height: 300 },
        large: { url: 'https://example.test/l', width: 800, height: 600 },
      },
    },
  ],
  limits: {
    maxImages: 20,
    maxFileSize: 10000000,
    supportedTypes: ['image/jpeg'],
  },
};
test('seller checklist reflects server-known readiness without requiring every failed upload to be READY', () => {
  assert.equal(
    sellerReadiness(base, null).find(
      (row) => row.label === 'Готовое главное фото',
    )?.ready,
    false,
  );
  assert.equal(
    sellerReadiness(base, media).every((row) => row.ready),
    true,
  );
  const failed = {
    ...media,
    items: [
      ...media.items,
      {
        ...media.items[0]!,
        id: 'other',
        status: 'FAILED' as const,
        isPrimary: false,
      },
    ],
  };
  assert.equal(
    sellerReadiness(base, failed).every((row) => row.ready),
    true,
  );
  const pending = {
    ...media,
    items: [
      ...media.items,
      {
        ...media.items[0]!,
        id: 'other',
        status: 'PROCESSING' as const,
        isPrimary: false,
      },
    ],
  };
  assert.equal(
    sellerReadiness(base, pending).every((row) => row.ready),
    false,
  );
  assert.equal(
    sellerReadiness(
      { ...base, part: { ...base.part, quantityAvailable: 0 } },
      media,
    ).every((row) => row.ready),
    false,
  );
});
test('vehicle readiness requires exact location but never a public map point', () => {
  const vehicle = {
    ...base,
    type: 'VEHICLE',
    location: null,
  } as unknown as OwnerListing;
  assert.equal(
    sellerReadiness(vehicle, media).find(
      (row) => row.label === 'Местоположение автомобиля',
    )?.ready,
    false,
  );
  const located = {
    ...vehicle,
    location: {
      city: 'Москва',
      region: null,
      countryCode: 'RU',
      exactPoint: { latitude: 55.75, longitude: 37.62 },
      publicPoint: null,
    },
  } as OwnerListing;
  assert.equal(
    sellerReadiness(located, media).every((row) => row.ready),
    true,
  );
});
test('part taxonomy retains parent-child order and does not loop on malformed legacy cycle', () => {
  const rows = [
    { id: 'child', name: 'Дочерняя', parentId: 'root' },
    { id: 'root', name: 'Корень', parentId: null },
    { id: 'cycle-a', name: 'A', parentId: 'cycle-b' },
    { id: 'cycle-b', name: 'B', parentId: 'cycle-a' },
  ];
  assert.deepEqual(
    categoryOptions(rows).map((row) => row.item.id),
    ['root', 'child', 'cycle-a', 'cycle-b'],
  );
});
test('seller moderation result keeps only seller-safe fields', async () => {
  const client = new AuthClient(async (path) =>
    path.endsWith('refresh')
      ? new Response(
          JSON.stringify({ accessToken: 'access', expiresIn: 600 }),
          { headers: { 'content-type': 'application/json' } },
        )
      : new Response(
          JSON.stringify({
            status: 'REJECTED',
            reasonCode: 'CONTENT',
            message: 'Уточните описание',
            decidedAt: '2026-01-01T00:00:00Z',
            internalNote: 'secret',
            moderatorId: 'secret',
          }),
          { headers: { 'content-type': 'application/json' } },
        ),
  );
  const result = await new ListingApi(client).moderationResult(id);
  assert.equal(result.message, 'Уточните описание');
  assert.equal(JSON.stringify(result).includes('secret'), false);
});
