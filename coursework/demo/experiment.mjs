import 'reflect-metadata';
import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { DataSource } from 'typeorm';

// Only the compiled test tree is used. Never load .env or connect to a configured database.
const root = resolve(import.meta.dirname, '../../apps/api/.test-build');
const load = createRequire(resolve(root, 'index.js'));
const { marketplaceEntities } = load('./src/platform/database/entity-registry');
const { fixture, seedMarketplaceFixture } = load(
  './test/support/marketplace-fixture',
);
const { seedReadyPhoto } = load('./test/support/ready-media-fixture');
import { startApi, serveWeb, origin } from './stand.mjs';
import { cars, cityBounds } from './stavropol.mjs';
import { prepareParts } from './parts.mjs';

async function prepare(source) {
  await seedMarketplaceFixture(source);
  await source.query('DELETE FROM listing_media');
  await source.query(
    "UPDATE listings SET description='Учебное объявление. Осмотр автомобиля по договорённости с продавцом.',price_minor=2500000",
  );
  await source.query(
    'UPDATE listing_locations SET public_point=ST_SnapToGrid(point,0.01) WHERE listing_id <> $1',
    [fixture.listings[2]],
  );
  for (const id of fixture.listings) await seedReadyPhoto(source, id);
}

async function selling(source, url, password, live, photos, parts) {
  async function post(path, body, token, version, status = 200) {
    const response = await fetch(url + '/api/v1/' + path, {
      method: 'POST',
      headers: {
        origin,
        'content-type': 'application/json',
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(version ? { 'if-match': '"' + version + '"' } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, path + ' ' + (data.code ?? ''));
    return data;
  }
  const login = async (name) =>
    (await post('auth/login', { email: name + '@example.test', password }))
      .accessToken;
  const seller = await login('seller');
  const draft = await post(
    'listings',
    {
      vehicle: {
        modelId: fixture.model,
        generationId: fixture.generation,
        year: 2022,
        mileageKm: 38000,
        bodyType: 'SEDAN',
        fuelType: 'PETROL',
        transmission: 'AUTOMATIC',
        driveType: 'RWD',
        condition: 'USED',
      },
      listing: {
        title: 'BMW 3 Series G20',
        description: 'Учебный автомобиль для показа публикации и продажи.',
        price: { amountMinor: '2300000', currency: 'EUR' },
      },
      location: {
        latitude: 52.38,
        longitude: 4.64,
        city: 'Haarlem',
        countryCode: 'NL',
      },
    },
    seller,
    undefined,
    201,
  );
  assert.equal(draft.status, 'DRAFT');
  const path = 'me/listings/' + draft.id;
  await seedReadyPhoto(source, draft.id);
  const moderator = await login('moderator');
  const denied = await post(
    path + '/submit',
    {},
    moderator,
    draft.version,
    403,
  );
  assert.equal(denied.code, 'SELLER_ACCESS_FORBIDDEN');
  if (live) {
    async function submitForReview(endpoint, { photo, input }, owner) {
      const item = await post(endpoint, input, owner, undefined, 201);
      await photos.attach(source, item.id, photo);
      const review = await post(
        'me/listings/' + item.id + '/submit',
        {},
        owner,
        item.version,
      );
      assert.equal(review.status, 'PENDING_MODERATION');
      return { item, review };
    }
    async function publishGroup(type, offers, owner) {
      const endpoint = type === 'PART' ? 'parts/listings' : 'listings';
      const ids = [];
      for (const offer of offers) {
        const { item, review } = await submitForReview(endpoint, offer, owner);
        const result = await post(
          'moderation/listings/' + item.id + '/approve',
          {},
          moderator,
          review.version,
        );
        assert.equal(result.status, 'PUBLISHED');
        ids.push(item.id);
      }
      const page = await (
        await fetch(
          url + '/api/v1/listings?type=' + type + '&bbox=' + cityBounds,
        )
      ).json();
      const map = await (
        await fetch(
          url +
            '/api/v1/search/listings/map?type=' +
            type +
            '&zoom=14&viewport=' +
            cityBounds,
        )
      ).json();
      assert.deepEqual(page.items.map((row) => row.id).sort(), ids.sort());
      assert.deepEqual(map.features.map((row) => row.listingId).sort(), ids);
      assert.equal(
        new Set(page.items.map((row) => row.cover.url)).size,
        offers.length,
      );
      console.log(type, ids.length, 'published and verified on map');
      return page.items[0].id;
    }
    const partsSeller = await login('parts');
    const publishedId = await publishGroup('VEHICLE', cars, seller);
    await publishGroup('PART', parts, partsSeller);

    // Keep two independent decisions for the course demonstration.
    const car = globalThis.structuredClone(
      cars.find((c) => c.photo === 'corolla'),
    );
    car.input.listing.title = 'Toyota Corolla SE 2.0 с комплектом зимних шин';
    car.input.listing.description =
      'Для бронирования переведите предоплату 30 000 рублей до осмотра. В комплекте зимние шины на дисках.\n\n' +
      car.input.listing.description;
    car.input.vehicle.mileageKm = 42300;
    car.input.listing.price.amountMinor = '224000000';
    const spare = globalThis.structuredClone(
      parts.find((p) => p.photo === 'fuses'),
    );
    spare.input.listing.title =
      'Ножевые предохранители для автомобиля, набор из 10 штук';
    spare.input.quantityAvailable = 3;
    spare.input.listing.price.amountMinor = '39000';
    const pendingCar = await submitForReview('listings', car, seller);
    const pendingPart = await submitForReview(
      'parts/listings',
      spare,
      partsSeller,
    );
    await post(
      'reports',
      {
        targetType: 'LISTING',
        targetId: publishedId,
        reason: 'MISLEADING_INFORMATION',
        details:
          'Учебный пример. В переписке продавец назвал другую цену. Проверьте объявление.',
      },
      await login('buyer'),
      undefined,
      201,
    );
    const queue = await fetch(url + '/api/v1/moderation/listings', {
      headers: { authorization: 'Bearer ' + moderator },
    });
    assert.equal(queue.status, 200);
    assert.deepEqual(
      (await queue.json()).items.map((row) => row.id).sort(),
      [pendingCar.item.id, pendingPart.item.id].sort(),
    );
    console.log(
      'Moderator queue verified: one car, one part. Demo report created.',
    );
    return;
  }
  const pending = await post(path + '/submit', {}, seller, draft.version);
  assert.equal(pending.status, 'PENDING_MODERATION');
  const approve = 'moderation/listings/' + draft.id + '/approve';
  await post(approve, {}, seller, pending.version, 403);
  const visible = async () =>
    (
      await (await fetch(url + '/api/v1/listings?type=VEHICLE')).json()
    ).items.some((row) => row.id === draft.id);
  assert.equal(await visible(), false);
  const published = await post(approve, {}, moderator, pending.version);
  assert.equal(published.status, 'PUBLISHED');
  assert.equal(await visible(), true);
  await post(path + '/mark-sold', {}, seller, pending.version, 409);
  const sold = await post(path + '/mark-sold', {}, seller, published.version);
  assert.equal(sold.status, 'SOLD');
  assert.equal(await visible(), false);
  console.log(
    'OK: DRAFT, PENDING_MODERATION, PUBLISHED, SOLD. Ownership, role and stale version checked.',
  );
}

async function experiment(source, url) {
  async function get(path, params, status = 200) {
    const endpoint = new URL('/api/v1/' + path, url);
    for (const [key, value] of Object.entries(params))
      endpoint.searchParams.set(key, value);
    const response = await fetch(endpoint);
    const result = await response.json();
    assert.equal(response.status, status, result.code);
    return result;
  }
  const origin = {
    type: 'VEHICLE',
    lat: '52.3676',
    lng: '4.9041',
    sort: 'distance',
  };
  const list = (params, status) => get('listings', params, status);
  const viewport = { viewport: '4,51,6,53', zoom: '12' };
  const rows = [];
  for (const [km, expected] of [
    [0, [0, 2, 1]],
    [10, [0]],
    [30, [0]],
    [40, [0, 2]],
    [80, [0, 2, 1]],
  ]) {
    const params = km ? { ...origin, radiusMeters: String(km * 1000) } : origin;
    const page = await list(params);
    assert.deepEqual(
      page.items.map((row) => row.id),
      expected.map((i) => fixture.listings[i]),
    );
    assert.equal(page.page.hasNextPage, false);
    const map = await get('search/listings/map', { ...params, ...viewport });
    assert.equal(map.truncated, false);
    const markers = map.features.map((marker) => marker.listingId).sort();
    assert.deepEqual(
      markers,
      expected
        .filter((i) => i !== 2)
        .map((i) => fixture.listings[i])
        .sort(),
    );
    for (const item of page.items) {
      assert.equal(
        Boolean(item.location.publicPoint),
        markers.includes(item.id),
      );
      assert.equal(item.location.distanceMeters % 1000, 0);
    }
    assert.doesNotMatch(
      JSON.stringify({ page, map }),
      /52\.0907|5\.1214|52\.3676|4\.9041|storageKey|sellerId|vin"/i,
    );
    rows.push({ km, params, page, map });
    console.log(
      km || 'all',
      page.items.map(
        (row) => row.location.city + ' ' + row.location.distanceMeters,
      ),
      markers.length,
    );
  }
  const measurements = [];
  for (const [mode, path, params] of [
    ['newest', 'listings', { type: 'VEHICLE' }],
    ['radius', 'listings', { ...origin, radiusMeters: '40000' }],
    [
      'map',
      'search/listings/map',
      { ...origin, radiusMeters: '40000', ...viewport },
    ],
  ]) {
    await get(path, params);
    const times = [];
    for (let i = 0; i < 15; i++) {
      const start = performance.now();
      const result = await get(path, params);
      times.push(Number((performance.now() - start).toFixed(2)));
      assert.equal(
        (result.items ?? result.features).length,
        { newest: 3, radius: 2, map: 1 }[mode],
      );
    }
    const sorted = [...times].sort((a, b) => a - b);
    console.log(mode, 'median, ms:', sorted[7]);
    measurements.push({ mode, times });
  }
  await writeFile(
    new URL('../measurements.csv', import.meta.url),
    [
      'run,newest_ms,radius_ms,map_ms',
      ...Array.from({ length: 15 }, (_, i) =>
        [i + 1, ...measurements.map((row) => row.times[i])].join(','),
      ),
    ].join('\n') + '\n',
  );
  const first = await list({ ...origin, limit: '1' });
  const second = await list({
    ...origin,
    limit: '1',
    cursor: first.page.nextCursor,
  });
  assert.equal(second.items[0].id, fixture.listings[2]);
  assert.equal(
    (
      await list(
        {
          ...origin,
          limit: '1',
          radiusMeters: '40000',
          cursor: first.page.nextCursor,
        },
        400,
      )
    ).code,
    'SEARCH_CURSOR_QUERY_MISMATCH',
  );
  assert.equal(
    (await list({ ...origin, bbox: '4,51,6,53' }, 400)).code,
    'GEO_CONFLICTING_FILTERS',
  );
  assert.equal(
    (await list({ priceFromMinor: '1' }, 400)).code,
    'SEARCH_INVALID_FILTER',
  );
  assert.equal(
    (await list({ yearFrom: '2023', yearTo: '2021' }, 400)).code,
    'VALIDATION_ERROR',
  );
  assert.equal(
    (
      await list(
        {
          yearFrom: '2022',
          mileageTo: '10000',
          currency: 'EUR',
          priceToMinor: '2500000',
          modelId: fixture.model,
        },
        200,
      )
    ).items.length,
    2,
  );
  assert.equal(
    (await get('listings/' + fixture.listings[2], {})).location.publicPoint,
    null,
  );
  assert.deepEqual(
    (await list({ bbox: '4.9041,52.3676,5,53' })).items.map((item) => item.id),
    [fixture.listings[0]],
  );
  assert.equal(
    (await list({ currency: 'USD', priceFromMinor: '1' })).items.length,
    0,
  );
  await source.query(
    "UPDATE listings SET status='SOLD',sold_at=CURRENT_TIMESTAMP WHERE id=$1",
    [fixture.listings[0]],
  );
  assert.equal((await list(origin)).items.length, 2);
  await source.query('DELETE FROM listing_media WHERE listing_id=$1', [
    fixture.listings[1],
  ]);
  assert.deepEqual(
    (await list(origin)).items.map((item) => item.id),
    [fixture.listings[2]],
  );
  return rows;
}

const db = await PGlite.create({ extensions: { postgis } });
const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port: 0 });
let source;
let api;
try {
  await server.start();
  const port = Number(server.getServerConn().split(':')[1]);
  assert.ok(port > 0);
  source = new DataSource({
    type: 'postgres',
    host: '127.0.0.1',
    username: 'postgres',
    database: 'postgres',
    port,
    entities: marketplaceEntities,
    migrations: [
      resolve(root, 'src/platform/database/migrations/*.js').replaceAll(
        '\\',
        '/',
      ),
    ],
    installExtensions: false,
    synchronize: false,
    extra: { max: 1, connectionTimeoutMillis: 10000 },
  });
  await source.initialize();
  const applied = await source.runMigrations();
  assert.ok(applied.length > 0);
  assert.equal(await source.showMigrations(), false);
  const [version] = await source.query('SELECT version(), postgis_version()');
  console.log('Migrations:', applied.length, version);
  await prepare(source);
  const live = process.argv.includes('--serve');
  const parts = live
    ? await source.transaction((manager) => prepareParts(manager, load))
    : [];
  const { app, password, photos } = await startApi(source, load);
  api = app;
  await selling(
    source,
    live ? origin : await api.getUrl(),
    password,
    live,
    photos,
    parts,
  );
  if (live) {
    console.log(
      'Учебные записи buyer@example.test, seller@example.test, parts@example.test, moderator@example.test. Временный пароль для этого запуска:',
      password,
    );
    await serveWeb();
  } else {
    const rows = await experiment(source, await api.getUrl());
    const template = await readFile(
      new URL('results.template.html', import.meta.url),
      'utf8',
    );
    const data = JSON.stringify(rows).replaceAll('<', '\\u003c');
    await writeFile(
      new URL('../experiment.html', import.meta.url),
      template.replace('/*DATA*/', () => data),
    );
    console.log('OK: coursework/experiment.html');
  }
} finally {
  await api?.close();
  if (source?.isInitialized) await source.destroy();
  await server.stop();
  await db.close();
}
