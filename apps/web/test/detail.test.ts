import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  galleryPhotos,
  groupedFitments,
  fitmentYears,
  detailMetadata,
  sellerMarker,
} from '../src/features/detail/detail-model';
import { fetchPublicDetail } from '../src/features/detail/public-detail-resource';
import {
  VehicleFacts,
  VehicleSpecifications,
} from '../src/features/detail/vehicle-detail';
import {
  PartFacts,
  PartNumbers,
  PartCompatibility,
} from '../src/features/detail/part-detail';
import { DetailLocation } from '../src/features/detail/detail-shell';
import { MediaGallery } from '../src/features/media/media-gallery';
import { vehicleDetail, partDetail, detailPhoto } from './detail-fixtures';

test('detail gallery filters non-READY media and preserves primary then order without mutation', () => {
  const photos = [
    detailPhoto(3),
    detailPhoto(1),
    { ...detailPhoto(2), status: 'FAILED' as const },
    detailPhoto(4),
  ];
  assert.deepEqual(
    galleryPhotos(photos).map((p) => p.sortOrder),
    [1, 3, 4],
  );
  assert.equal(photos[0]!.sortOrder, 3);
  const html = renderToStaticMarkup(
    createElement(MediaGallery, { photos, title: 'Название', type: 'PART' }),
  );
  assert.match(html, /Фотографии запчасти/);
  assert.match(html, /главное фото/);
  assert.doesNotMatch(html, /2\/medium.webp/);
  assert.equal((html.match(/<img[^>]+fetchPriority="high"/g) ?? []).length, 1);
  assert.match(html, /aria-label="Следующее фото"/);
});
test('empty gallery is a semantic placeholder with no broken image', () => {
  const html = renderToStaticMarkup(
    createElement(MediaGallery, { photos: [], type: 'PART' }),
  );
  assert.match(html, /Фотографии отсутствуют/);
  assert.doesNotMatch(html, /<img/);
});
test('vehicle facts and specs localize enums and omit missing optional/internal fields', () => {
  const vehicle = { ...vehicleDetail.vehicle, vin: 'PRIVATE-VIN', version: 42 };
  const html =
    renderToStaticMarkup(createElement(VehicleFacts, { vehicle })) +
    renderToStaticMarkup(createElement(VehicleSpecifications, { vehicle }));
  assert.match(html, /Автоматическая/);
  assert.match(html, /Бензин/);
  assert.match(html, /Седан/);
  assert.doesNotMatch(
    html,
    /PRIVATE-VIN|SEDAN|PETROL|AUTOMATIC|Мощность|Объём двигателя|Поколение|Цвет<|version/,
  );
  assert.match(html, /<dl/);
  assert.match(html, /2022/);
});
test('part facts preserve exact stock, optional brand and distinct technical numbers', () => {
  const part = { ...partDetail.part, brand: null, quantityAvailable: 0 };
  const html =
    renderToStaticMarkup(createElement(PartFacts, { part })) +
    renderToStaticMarkup(createElement(PartNumbers, { part }));
  assert.match(html, /0 шт/);
  assert.match(html, /Новая/);
  assert.match(html, /Номер OEM/);
  assert.match(html, /Номер производителя/);
  assert.doesNotMatch(html, /Бренд|undefined|NEW/);
  assert.equal(
    renderToStaticMarkup(
      createElement(PartNumbers, {
        part: { ...part, oemNumber: null, manufacturerPartNumber: null },
      }),
    ),
    '',
  );
});
test('fitment grouping retains separate open year scopes and seller provenance', () => {
  const scope = partDetail.part.fitments[0]!;
  const rows = [
    scope,
    { ...scope, yearFrom: null, yearTo: 2020 },
    { ...scope, yearFrom: 2025, yearTo: null },
  ];
  assert.equal(groupedFitments(rows)[0]!.models[0]!.scopes.length, 3);
  assert.equal(fitmentYears(rows[1]!), 'до 2020');
  assert.equal(fitmentYears(rows[2]!), 'с 2025');
  assert.equal(fitmentYears({ yearFrom: null, yearTo: null }), 'Все годы');
  const html = renderToStaticMarkup(
    createElement(PartCompatibility, {
      part: { ...partDetail.part, fitments: rows },
    }),
  );
  assert.match(html, /Указана продавцом/);
  assert.match(html, /<h3>BMW/);
  assert.match(html, /Все поколения/);
});
test('universal and corrupt empty specific fitment have distinct safe states', () => {
  const universal = renderToStaticMarkup(
    createElement(PartCompatibility, {
      part: { ...partDetail.part, fitmentMode: 'UNIVERSAL', fitments: [] },
    }),
  );
  const missing = renderToStaticMarkup(
    createElement(PartCompatibility, {
      part: { ...partDetail.part, fitments: [] },
    }),
  );
  assert.match(universal, /Универсальная запчасть/);
  assert.match(missing, /совместимости недоступна/);
  assert.doesNotMatch(missing, /Универсальная запчасть/);
});
test('detail location never falls back from missing publicPoint to extra exactPoint', () => {
  const location = {
    ...vehicleDetail.location!,
    publicPoint: null,
    exactPoint: { latitude: 12.345678, longitude: 67.891234 },
  };
  const html = renderToStaticMarkup(
    createElement(DetailLocation, { location, type: 'VEHICLE' }),
  );
  assert.match(html, /Амстердам/);
  assert.doesNotMatch(html, /12.345678|67.891234|mapLat/);
  const publicHtml = renderToStaticMarkup(
    createElement(DetailLocation, {
      location: {
        ...location,
        publicPoint: { latitude: 52.37, longitude: 4.89 },
      },
      type: 'PART',
    }),
  );
  assert.match(publicHtml, /mapLat=52.3700/);
  assert.doesNotMatch(publicHtml, /exactPoint|12.345678/);
});
test('metadata uses public text only and canonical subtype URL', () => {
  const metadata = detailMetadata({
    ...partDetail,
    description: 'Long\n'.repeat(80),
  });
  assert.equal(metadata.description.length, 160);
  assert.doesNotMatch(metadata.description, /\n/);
  assert.equal(metadata.alternates.canonical, `/parts/${partDetail.id}`);
  assert.doesNotMatch(
    JSON.stringify(metadata),
    new RegExp(partDetail.seller.id),
  );
});
test('owner presentation marker is listing-scoped and does not contain seller UUID', async () => {
  const marker = await sellerMarker(vehicleDetail.id, vehicleDetail.seller.id);
  assert.match(marker, /^[a-f0-9]{64}$/);
  assert.ok(!marker.includes(vehicleDetail.seller.id));
  assert.notEqual(
    marker,
    await sellerMarker(partDetail.id, vehicleDetail.seller.id),
  );
  assert.equal(
    marker,
    await sellerMarker(vehicleDetail.id, vehicleDetail.seller.id),
  );
});
test('server detail fetch is bounded, no-store, single request and allowlisted', async () => {
  let calls = 0;
  const result = await fetchPublicDetail(
    'http://api.test',
    'VEHICLE',
    vehicleDetail.id,
    async (input, init) => {
      calls++;
      assert.equal(
        String(input),
        `http://api.test/api/v1/listings/${vehicleDetail.id}`,
      );
      assert.equal(init?.cache, 'no-store');
      assert.ok(init?.signal);
      assert.ok(!new Headers(init?.headers).has('authorization'));
      return new Response(
        JSON.stringify({
          ...vehicleDetail,
          version: 5,
          seller: { ...vehicleDetail.seller, email: 'private@example.test' },
          vehicle: { ...vehicleDetail.vehicle, vin: 'SECRET' },
          location: {
            ...vehicleDetail.location,
            exactPoint: { latitude: 1, longitude: 2 },
          },
        }),
      );
    },
  );
  assert.equal(calls, 1);
  assert.equal(result.status, 'ready');
  assert.doesNotMatch(
    JSON.stringify(result),
    /SECRET|private@example.test|exactPoint|version/,
  );
});
test('detail transport distinguishes privacy-safe not found from upstream/malformed failures', async () => {
  const never: typeof fetch = async () => {
    throw new Error('must not fetch');
  };
  assert.deepEqual(
    await fetchPublicDetail('http://api.test', 'PART', '../../private', never),
    { status: 'not-found' },
  );
  for (const status of [404, 429, 503]) {
    assert.deepEqual(
      await fetchPublicDetail(
        'http://api.test',
        'PART',
        partDetail.id,
        async () => new Response('internal secret', { status }),
      ),
      { status: status === 404 ? 'not-found' : 'error' },
    );
  }
  assert.deepEqual(
    await fetchPublicDetail(
      'http://api.test',
      'VEHICLE',
      vehicleDetail.id,
      async () => new Response('{}'),
    ),
    { status: 'error' },
  );
  assert.deepEqual(
    await fetchPublicDetail('http://api.test', 'PART', partDetail.id, never),
    { status: 'error' },
  );
});
