import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { login, observeBrowserErrors, users } from './helpers';
import { detailDatabase, resetDetailLoginIpBudget } from './detail-fixture';

let sellerEmail: string;
test.beforeAll(async ({ browserName }, info) => {
  void browserName;
  await resetDetailLoginIpBudget();
  sellerEmail = `ui6-seller-${info.project.name.replace(/[^a-z0-9]/gi, '-')}@example.test`;
  const db = await detailDatabase();
  try {
    await db.query('BEGIN');
    await db.query(
      `INSERT INTO users(id,email_normalized,display_name,status,email_verified_at)
      VALUES($1,$2,'UI6 seller','ACTIVE',CURRENT_TIMESTAMP)
      ON CONFLICT(email_normalized) DO NOTHING`,
      [randomUUID(), sellerEmail],
    );
    const result = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE email_normalized=$1',
      [sellerEmail],
    );
    const id = result.rows[0]?.id;
    if (!id) throw new Error('E2E seller fixture missing user');
    await db.query(
      `INSERT INTO user_credentials(user_id,password_hash)
      SELECT $1, credential.password_hash FROM user_credentials credential
      JOIN users account ON account.id=credential.user_id
      WHERE account.email_normalized=$2 ON CONFLICT(user_id) DO NOTHING`,
      [id, users.seller],
    );
    await db.query(
      "INSERT INTO user_roles(user_id,role) VALUES($1,'USER') ON CONFLICT DO NOTHING",
      [id],
    );
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
});
test.afterAll(resetDetailLoginIpBudget);

async function advanceVersion(url: string, title: string, quantity?: number) {
  const id = new URL(url).pathname.split('/').at(-1);
  if (!id || !/^[0-9a-f-]{36}$/.test(id))
    throw new Error('Invalid fixture listing URL');
  const db = await detailDatabase();
  try {
    await db.query('BEGIN');
    await db.query(
      'UPDATE listings SET title=$1,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=$2',
      [title, id],
    );
    if (quantity !== undefined)
      await db.query(
        'UPDATE part_listings SET quantity_available=$1 WHERE listing_id=$2',
        [quantity, id],
      );
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}
async function setSellerStatus(
  url: string,
  status: 'REJECTED' | 'PENDING_MODERATION',
) {
  const id = new URL(url).pathname.split('/').at(-1);
  if (!id || !/^[0-9a-f-]{36}$/.test(id))
    throw new Error('Invalid fixture listing URL');
  const db = await detailDatabase();
  try {
    await db.query('BEGIN');
    await db.query(
      'UPDATE listings SET status=$1,submitted_at=CURRENT_TIMESTAMP,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=$2',
      [status, id],
    );
    if (status === 'REJECTED') {
      await db.query(
        `INSERT INTO moderation_actions(moderator_id,target_type,listing_id,action,reason_code,seller_message,internal_note)
        SELECT moderator.id,'LISTING',$1,'REJECT_LISTING','INCOMPLETE_DETAILS','Уточните описание объявления','INTERNAL UI6 SECRET'
        FROM users moderator WHERE moderator.email_normalized=$2`,
        [id, users.moderator],
      );
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}

async function addReadyPrimaryMedia(url: string) {
  const listingId = new URL(url).pathname.split('/').at(-1);
  if (!listingId || !/^[0-9a-f-]{36}$/.test(listingId))
    throw new Error('Invalid fixture listing URL');
  const db = await detailDatabase();
  const mediaId = randomUUID();
  try {
    await db.query('BEGIN');
    await db.query(
      `INSERT INTO listing_media(id,listing_id,storage_key,sort_order,is_primary,status,width,height)
       VALUES($1,$2,$3,0,true,'READY',960,640)`,
      [mediaId, listingId, `media/${mediaId}/source/ui6`],
    );
    for (const variant of ['thumbnail', 'medium', 'large'])
      await db.query(
        `INSERT INTO listing_media_variants(media_id,kind,storage_key,width,height,size)
         VALUES($1,$2,$3,960,640,100)`,
        [mediaId, variant, `media/${mediaId}/variants/ui6/${variant}.webp`],
      );
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}

test('vehicle draft separates save from review and keeps exact location private @critical @mobile', async ({
  page,
}, info) => {
  await login(page, sellerEmail);
  const clean = observeBrowserErrors(
    page,
    [409],
    ['WebSocket is closed before the connection is established'],
  );
  const conflicts: string[] = [];
  page.on('response', (response) => {
    if (response.status() === 409) conflicts.push(response.url());
  });
  await page.goto('/sell');
  await expect(page.locator('h1')).toHaveCount(1);
  await page.getByRole('link', { name: 'Автомобиль', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Продать автомобиль' }),
  ).toBeVisible();
  await page.getByLabel('Марка').selectOption({ index: 1 });
  await expect
    .poll(() => page.getByLabel('Модель').locator('option').count())
    .toBeGreaterThan(1);
  await page.getByLabel('Модель').selectOption({ index: 1 });
  await page.getByLabel('Год выпуска').fill('2020');
  await page.getByLabel('Пробег, км').fill('22000');
  for (const [label, value] of [
    ['Кузов', 'SEDAN'],
    ['Топливо', 'PETROL'],
    ['Коробка передач', 'AUTOMATIC'],
    ['Привод', 'FWD'],
    ['Состояние', 'USED'],
  ])
    await page.getByLabel(label, { exact: true }).selectOption(value);
  await page.getByLabel('Заголовок').fill('UI6 автомобиль');
  await page.getByLabel('Описание').fill('Тестовое описание для черновика');
  await page.getByLabel('Цена за объявление').fill('12500,50');
  await expect(
    page.getByText(/Точное местоположение видно только вам/),
  ).toHaveCount(0);
  await page.getByLabel('Указать местоположение').check();
  await expect(
    page.getByText(/Точное местоположение видно только вам/),
  ).toBeVisible();
  await page.getByLabel('Город').fill('Москва');
  await expect(page.locator('.seller-public-preview')).toContainText('Москва');
  await expect(page.locator('.seller-public-preview')).toContainText(
    'Точные координаты не подставляются',
  );
  await page.getByLabel('Указать местоположение').uncheck();
  await page.screenshot({
    path: info.outputPath('vehicle-create.png'),
    fullPage: true,
  });
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(
    axe.violations.filter(
      (row) => row.impact === 'serious' || row.impact === 'critical',
    ),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Создать черновик' }).click();
  await expect(page).toHaveURL(/\/account\/listings\/[0-9a-f-]{36}/);
  await expect(page.getByText('Местоположение автомобиля')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Отправить на модерацию' }).first(),
  ).toBeDisabled();
  await page.getByLabel('Заголовок').fill('Несохранённый автомобиль');
  await advanceVersion(page.url(), 'Новая версия автомобиля');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(
    page.getByText('Данные изменились в другой вкладке.'),
  ).toBeVisible();
  await expect(page.getByLabel('Заголовок')).toHaveValue(
    'Несохранённый автомобиль',
  );
  await page
    .getByRole('button', { name: 'Обновить данные', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Обновить данные' })
    .click();
  await expect(page.getByLabel('Заголовок')).toHaveValue(
    'Новая версия автомобиля',
  );
  expect(conflicts).toHaveLength(1);
  await setSellerStatus(page.url(), 'REJECTED');
  await page.reload();
  await expect(page.getByText('Уточните описание объявления')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Сохранить изменения' }),
  ).toBeVisible();
  await expect(page.getByText('INTERNAL UI6 SECRET')).toHaveCount(0);
  await setSellerStatus(page.url(), 'PENDING_MODERATION');
  await page.reload();
  await expect(
    page.getByText('Редактирование в этом статусе недоступно.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Сохранить изменения' }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  clean();
});

test('part compatibility scopes confirm deletion and universal draft stays editable @critical @mobile', async ({
  page,
}, info) => {
  await login(page, sellerEmail);
  const clean = observeBrowserErrors(
    page,
    [409],
    ['WebSocket is closed before the connection is established'],
  );
  const conflicts: string[] = [];
  page.on('response', (response) => {
    if (response.status() === 409) conflicts.push(response.url());
  });
  await page.goto('/sell/part');
  await expect(
    page.getByRole('heading', { name: 'Продать запчасть' }),
  ).toBeVisible();
  await page
    .getByRole('radio', { name: 'Для определённых автомобилей' })
    .check();
  await page.getByLabel('Марка').selectOption({ index: 1 });
  await expect
    .poll(() => page.getByLabel('Модель').locator('option').count())
    .toBeGreaterThan(1);
  await page.getByLabel('Модель').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Добавить автомобиль' }).click();
  await expect(page.locator('.seller-fitments li')).toHaveCount(1);
  await page.getByRole('radio', { name: 'Универсальная' }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Удалить выбранную совместимость?',
  );
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.locator('.seller-fitments li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Удалить вариант 1' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Удалить вариант' })
    .click();
  await expect(page.locator('.seller-fitments li')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Универсальная' }).check();
  await expect(
    page.getByRole('radio', { name: 'Универсальная' }),
  ).toBeChecked();
  await expect
    .poll(() => page.getByLabel('Категория').locator('option').count())
    .toBeGreaterThan(1);
  await page.getByLabel('Категория').selectOption({ index: 1 });
  await page.getByLabel('Название запчасти').fill('UI6 деталь');
  await page.getByLabel('Заголовок').fill('UI6 запчасть');
  await page.getByLabel('Описание').fill('Тестовая деталь');
  await page.getByLabel('Цена за объявление').fill('1000');
  await page.screenshot({
    path: info.outputPath('part-create.png'),
    fullPage: true,
  });
  const axe = await new AxeBuilder({ page }).include('main').analyze();
  expect(
    axe.violations.filter(
      (row) => row.impact === 'serious' || row.impact === 'critical',
    ),
  ).toEqual([]);
  await page.getByRole('button', { name: 'Создать черновик' }).click();
  await expect(page).toHaveURL(/\/account\/listings\/[0-9a-f-]{36}/);
  await expect(page.getByText('Готовое главное фото')).toBeVisible();
  await page.getByLabel('Количество').fill('4');
  await advanceVersion(page.url(), 'Новая версия запчасти', 6);
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(
    page.getByText('Данные изменились в другой вкладке.'),
  ).toBeVisible();
  await expect(page.getByLabel('Количество')).toHaveValue('4');
  await page
    .getByRole('button', { name: 'Обновить данные', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Обновить данные' })
    .click();
  await expect(page.getByLabel('Количество')).toHaveValue('6');
  expect(conflicts).toHaveLength(1);
  await setSellerStatus(page.url(), 'REJECTED');
  await page.reload();
  await expect(page.getByText('Уточните описание объявления')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Сохранить изменения' }),
  ).toBeVisible();
  await expect(page.getByText('INTERNAL UI6 SECRET')).toHaveCount(0);
  await page.route(
    (url) => url.pathname.includes('/variants/ui6/'),
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQyD7zH4QZYAwATi4JWdZhEB0AAAAASUVORK5CYII=',
          'base64',
        ),
      }),
  );
  await addReadyPrimaryMedia(page.url());
  await page.reload();
  await expect(page.getByText('Готовое главное фото')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Отправить на модерацию' }).first(),
  ).toBeEnabled();
  await page
    .getByRole('button', { name: 'Отправить на модерацию' })
    .first()
    .click();
  await expect(
    page.getByText('Объявление отправлено на модерацию.'),
  ).toBeVisible();
  await expect(page.getByText('На модерации').first()).toBeVisible();
  await expect(
    page.getByText('Редактирование в этом статусе недоступно.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Сохранить изменения' }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  clean();
});
