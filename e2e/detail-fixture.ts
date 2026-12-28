import { createHmac, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { createClient } from 'redis';

// All browser projects share one loopback address. Give this fixture a fresh
// IP login budget without changing production limits or clearing identity limits.
// These are UI tests, not a rate-limit test; no other Redis state is touched.
export async function resetDetailLoginIpBudget() {
  if (process.env.DATABASE_NAME !== 'marketplace_e2e_test')
    throw new Error('Detail fixture requires isolated E2E database');
  const secret = process.env.AUTH_ACCESS_TOKEN_SECRET;
  if (!secret) throw new Error('Missing E2E auth configuration');
  const redis = createClient({
    socket: {
      host: process.env.REDIS_HOST,
      port: Number(process.env.REDIS_PORT),
      reconnectStrategy: false,
      connectTimeout: 3000,
    },
    password: process.env.REDIS_PASSWORD,
  });
  await redis.connect();
  try {
    const keys = ['127.0.0.1', '::ffff:127.0.0.1', '::1'].map((ip) => {
      const digest = createHmac('sha256', Buffer.from(secret, 'hex'))
        .update(`auth-rate:login:ip:${ip}`)
        .digest('hex');
      return `auth-rate:marketplace_e2e_test:login:ip:${digest}`;
    });
    await redis.del(keys);
  } finally {
    await redis.quit();
  }
}

export const detailIds = {
  vehicle: '95000000-0000-4000-8000-000000000001',
  sold: '95000000-0000-4000-8000-000000000002',
  universal: '95000000-0000-4000-8000-000000000003',
  specific: '95000000-0000-4000-8000-000000000004',
};
export async function detailDatabase() {
  if (process.env.DATABASE_NAME !== 'marketplace_e2e_test')
    throw new Error('Detail fixture requires isolated E2E database');
  const client = new Client({
    host: process.env.DATABASE_HOST,
    port: Number(process.env.DATABASE_PORT),
    database: process.env.DATABASE_NAME,
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
  });
  await client.connect();
  return client;
}
export async function seedDetailCases() {
  const db = await detailDatabase();
  try {
    await db.query('BEGIN');
    for (const [kind, id] of Object.entries(detailIds)) {
      const part = kind === 'universal' || kind === 'specific';
      const source = part
        ? '93000000-0000-4000-8000-000000000001'
        : '60000000-0000-4000-8000-000000000001';
      await db.query(
        `INSERT INTO listings(id,seller_id,type,title,description,price_minor,currency,status,published_at,sold_at)
        SELECT $1,seller_id,type,$2,$3,price_minor,currency,$4::varchar,published_at,CASE WHEN $4::varchar='SOLD' THEN CURRENT_TIMESTAMP ELSE NULL END FROM listings WHERE id=$5`,
        [
          id,
          `UI5 ${kind} — ${'Подробное название объявления '.repeat(5)}`.slice(
            0,
            200,
          ),
          `Описание продавца\n<script>window.detailUnsafe=true</script>\n${'Подробности и характеристики. '.repeat(100)}`,
          kind === 'sold' ? 'SOLD' : 'PUBLISHED',
          source,
        ],
      );
      if (!part)
        await db.query(
          `INSERT INTO vehicle_listings(listing_id,type,vehicle_id) SELECT $1,'VEHICLE',vehicle_id FROM vehicle_listings WHERE listing_id=$2`,
          [id, source],
        );
      else {
        await db.query(
          `INSERT INTO parts(id,category_id,brand_id,name,condition,manufacturer_part_number,oem_number,fitment_mode)
          SELECT $1,category_id,NULL,name,condition,$2,$3,$4 FROM parts WHERE id=(SELECT part_id FROM part_listings WHERE listing_id=$5)`,
          [
            id,
            'MANUFACTURER-'.repeat(7),
            'OEM-'.repeat(24),
            kind === 'universal' ? 'UNIVERSAL' : 'VEHICLE_SPECIFIC',
            source,
          ],
        );
        await db.query(
          `INSERT INTO part_listings(listing_id,type,part_id,quantity_available) VALUES ($1,'PART',$1,3)`,
          [id],
        );
        if (kind === 'specific')
          await db.query(
            `INSERT INTO part_fitments(part_id,model_id,generation_id,year_from,year_to)
          SELECT $1,model_id,NULL,1950 + n,1950 + n FROM part_fitments CROSS JOIN generate_series(0,49) n WHERE part_id=(SELECT part_id FROM part_listings WHERE listing_id=$2)`,
            [id, source],
          );
      }
      await db.query(
        `INSERT INTO listing_locations(listing_id,point,public_point,city,region,country_code)
        SELECT $1,ST_SetSRID(ST_MakePoint(12.345678,67.891234),4326),$3::geometry,city,region,country_code FROM listing_locations WHERE listing_id=$2`,
        [id, source, kind === 'vehicle' ? 'SRID=4326;POINT(4.89 52.37)' : null],
      );
      if (kind === 'sold' || kind === 'universal') continue;
      for (let index = 0; index < 8; index++) {
        const mediaId = randomUUID();
        await db.query(
          `INSERT INTO listing_media(id,listing_id,storage_key,sort_order,is_primary,status,width,height) VALUES ($1,$2,$3,$4,$5,'READY',960,640)`,
          [mediaId, id, `media/${mediaId}/source/ui5`, index, index === 0],
        );
        for (const variant of ['thumbnail', 'medium', 'large'])
          await db.query(
            `INSERT INTO listing_media_variants(media_id,kind,storage_key,width,height,size) VALUES ($1,$2,$3,960,640,100)`,
            [mediaId, variant, `media/${mediaId}/variants/ui5/${variant}.webp`],
          );
      }
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}
export async function removeDetailCases() {
  const db = await detailDatabase();
  const ids = Object.values(detailIds);
  try {
    await db.query('BEGIN');
    await db.query(
      'DELETE FROM listing_media WHERE listing_id=ANY($1::uuid[])',
      [ids],
    );
    await db.query(
      'DELETE FROM listing_locations WHERE listing_id=ANY($1::uuid[])',
      [ids],
    );
    await db.query(
      'DELETE FROM vehicle_listings WHERE listing_id=ANY($1::uuid[])',
      [ids],
    );
    await db.query(
      'DELETE FROM part_listings WHERE listing_id=ANY($1::uuid[])',
      [ids],
    );
    await db.query('DELETE FROM part_fitments WHERE part_id=ANY($1::uuid[])', [
      ids,
    ]);
    await db.query('DELETE FROM parts WHERE id=ANY($1::uuid[])', [ids]);
    await db.query('DELETE FROM listings WHERE id=ANY($1::uuid[])', [ids]);
    await db.query('COMMIT');
  } finally {
    await db.end();
  }
}
