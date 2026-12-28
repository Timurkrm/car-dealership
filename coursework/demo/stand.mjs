import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { readFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { Test } from '@nestjs/testing';
import { hash } from 'argon2';
import { cityQuery, localPhotos } from './stavropol.mjs';
import { localMap } from './local-map.mjs';

const root = resolve(import.meta.dirname, '../..');
const require = createRequire(import.meta.url);
// Separate, fixed loopback hosts isolate cookies between concurrent local demos.
export const origin =
  process.env.COURSE_PREVIEW === 'ai'
    ? 'http://127.0.0.4:3284'
    : process.env.COURSE_PREVIEW === 'moderation'
      ? 'http://127.0.0.3:3283'
      : process.env.COURSE_PREVIEW === 'parts'
        ? 'http://127.0.0.2:3282'
        : process.env.COURSE_STAVROPOL === '1'
          ? 'http://localhost:3281'
          : 'http://127.0.0.1:3280';
const host = new URL(origin);
const port = Number(host.port);
const web = resolve(
  root,
  port === 3280 ? '.tools/course-web' : '.tools/course-web-' + port,
);
const bindAddress = host.hostname === 'localhost' ? '127.0.0.1' : host.hostname;
const options = {
  API_URL: origin,
  WEB_URL: origin,
  WEB_PORT: host.port,
  NEXT_PUBLIC_MAP_STYLE_URL: origin + '/course-style.json',
  NEXT_PUBLIC_MAP_ATTRIBUTION: 'Natural Earth · учебный стенд',
  NEXT_TELEMETRY_DISABLED: '1',
  NODE_ENV: 'production',
};

// The normal .next output, deployment config and local database stay untouched.
async function prepareWeb() {
  await mkdir(web, { recursive: true });
  for (const name of ['src', 'public', 'package.json', 'tsconfig.json'])
    await cp(resolve(root, 'apps/web', name), resolve(web, name), {
      recursive: true,
    });
  // Nest and Next share one loopback origin. No proxy or deployment .env needed.
  await writeFile(
    resolve(web, 'next.config.ts'),
    `
 import {resolve} from 'node:path';
 import {webSecurityHeaders} from './src/security-headers';
 export default {
   outputFileTracingRoot:resolve(process.cwd(),'../..'),
   agentRules:false,poweredByHeader:false,
   headers:async()=>[{source:'/:path*',headers:webSecurityHeaders()}],
 };`,
  );
  const result = spawnSync(
    process.execPath,
    [require.resolve('next/dist/bin/next'), 'build'],
    { cwd: web, env: { ...process.env, ...options }, stdio: 'inherit' },
  );
  if (result.status !== 0) throw new Error('Course demo web build failed');
  Object.assign(process.env, options);
  const { config } = JSON.parse(
    await readFile(resolve(web, '.next/required-server-files.json'), 'utf8'),
  );
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
  const next = require('next')({
    dir: web,
    dev: false,
    hostname: bindAddress,
    port,
  });
  await next.prepare();
  return next;
}

function localLimits() {
  const windows = new Map();
  return {
    async check() {},
    async consumeLimits(keys, limits, seconds) {
      const now = Date.now();
      for (const [key, value] of windows)
        if (value.until <= now) windows.delete(key);
      let retry = 0;
      keys.forEach((key, i) => {
        const value = windows.get(key) ?? {
          count: 0,
          until: now + seconds * 1000,
        };
        if (windows.size >= 5000 && !windows.has(key))
          throw new Error('Local limit reached');
        value.count++;
        windows.set(key, value);
        if (value.count > limits[i])
          retry = Math.max(retry, Math.ceil((value.until - now) / 1000));
      });
      return retry;
    },
  };
}

let next;
export async function startApi(source, load) {
  const live = process.argv.includes('--serve');
  const { AppModule } = load('./src/app.module');
  const { configureApp } = load('./src/bootstrap');
  const { parseConfig } = load('./src/config/config');
  const { DatabaseConnection } = load(
    './src/platform/database/database.connection',
  );
  const { ObjectStorage } = load('./src/platform/storage/object-storage');
  const { RedisConnection } = load('./src/platform/redis/redis.connection');
  const { RealtimePublisher } = load(
    './src/platform/realtime/realtime-publisher',
  );
  const { MediaProcessingQueue } = load(
    './src/modules/media/infrastructure/queue/media-queue',
  );
  const { MessagingGateway } = load(
    './src/modules/messaging/realtime/messaging.gateway',
  );
  const { userRoom, sessionRoom, REALTIME_EVENTS } = load(
    './src/platform/realtime/realtime-events',
  );
  const { PASSWORD_HASH_OPTIONS } = load(
    './src/modules/auth/infrastructure/crypto/password-hasher',
  );
  const config = parseConfig({
    ...parseEnv(await readFile(resolve(root, '.env.e2e.example'), 'utf8')),
    WEB_URL: origin,
    AI_MODERATION_ENABLED: process.argv.includes('--serve') ? 'true' : 'false',
    AUTH_ACCESS_TOKEN_SECRET: randomBytes(32).toString('hex'),
    LOG_LEVEL: 'error',
    SWAGGER_ENABLED: 'false',
  });
  const { ImageProcessor } = load(
    './src/modules/media/infrastructure/image/image-processor',
  );
  const photos = localPhotos(new ImageProcessor(config), origin);
  let socket;
  const events = {
    notificationCreated(id, payload) {
      return this.users([id], REALTIME_EVENTS.notificationCreated, payload);
    },
    async users(ids, event, payload) {
      for (const id of new Set(ids))
        socket.to(userRoom(id)).emit(event, payload);
    },
    async disconnectSession(id) {
      socket.in(sessionRoom(id)).disconnectSockets(true);
    },
  };
  const module = await Test.createTestingModule({
    imports: [AppModule.register(config)],
  })
    .overrideProvider(DatabaseConnection)
    .useValue({ source, check: async () => source.query('SELECT 1') })
    .overrideProvider(RedisConnection)
    .useValue(localLimits())
    .overrideProvider(RealtimePublisher)
    .useValue(events)
    .overrideProvider(MediaProcessingQueue)
    .useValue({})
    .overrideProvider(ObjectStorage)
    .useValue({
      readUrl: photos.readUrl,
      head: photos.head,
      readBounded: photos.readBounded,
    })
    .compile();
  const app = module.createNestApplication({
    bodyParser: false,
    logger: false,
  });
  try {
    const password = randomBytes(12).toString('base64url') + '!9a';
    const digest = await hash(password, PASSWORD_HASH_OPTIONS);
    await source.query('UPDATE users SET email_verified_at=CURRENT_TIMESTAMP');
    await source.query(
      'INSERT INTO user_credentials(user_id,password_hash) SELECT id,$1 FROM users ON CONFLICT(user_id) DO UPDATE SET password_hash=EXCLUDED.password_hash',
      [digest],
    );
    if (live) {
      next = await prepareWeb();
      const handler = next.getRequestHandler();
      const { style, files } = await localMap(origin);
      const car = await readFile(resolve(import.meta.dirname, 'car.svg'));
      app.use((req, res, proceed) => {
        if (
          req.headers.host !== host.host ||
          (req.headers.origin && req.headers.origin !== origin)
        )
          return res.sendStatus(403);
        if (req.path === '/course-style.json') return res.json(style);
        if (files.has(req.path))
          return res.type('application/geo+json').send(files.get(req.path));
        if (photos.assets.has(req.path))
          return res.type('image/webp').send(photos.assets.get(req.path));
        if (req.path === '/course-car.svg') return res.type('svg').send(car);
        if (req.path.startsWith('/api/')) {
          if (req.method !== 'GET' && req.path.includes('/media'))
            return res.status(501).json({ code: 'DEMO_MEDIA_DISABLED' });
          return proceed();
        }
        return handler(req, res);
      });
    }
    configureApp(app, config);
    await app.listen(live ? port : 0, bindAddress);
    socket = app.get(MessagingGateway).server;
    return { app, password, photos };
  } catch (error) {
    await app.close();
    await next?.close();
    throw error;
  }
}

export async function serveWeb() {
  console.log(
    'Учебный стенд готов. Откройте ' +
      origin +
      '/cars?view=split&mapLat=52.15&mapLng=4.8&mapZoom=7&lat=52.3676&lng=4.9041&sort=distance&radiusMeters=40000',
  );
  console.log('Автомобили в Ставрополе', origin + '/cars' + cityQuery);
  console.log('Запчасти в Ставрополе', origin + '/parts' + cityQuery);
  console.log('Только учебные данные. Для остановки нажмите Ctrl+C.');
  await new Promise((done) => {
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  await next.close();
}
