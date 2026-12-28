import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { login, users, observeBrowserErrors } from './helpers';
import {
  detailIds,
  seedDetailCases,
  removeDetailCases,
  resetDetailLoginIpBudget,
} from './detail-fixture';

test.beforeAll(async () => {
  await resetDetailLoginIpBudget();
  await removeDetailCases();
  await seedDetailCases();
});
test.afterAll(removeDetailCases);
test.beforeEach(async ({ page }) => {
  await page.route('**/variants/ui5/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640"><rect width="960" height="640" fill="#dce3ed"/><path d="M200 400V270h100l60-80h240l70 80h90v130Z" fill="#596a80"/><circle cx="330" cy="400" r="45" fill="#202b3d"/><circle cx="640" cy="400" r="45" fill="#202b3d"/></svg>',
    }),
  );
});
async function accessible(page: Page) {
  const result = await new AxeBuilder({ page }).include('main').analyze();
  expect(
    result.violations.filter(
      (row) => row.impact === 'serious' || row.impact === 'critical',
    ),
  ).toEqual([]);
}
for (const kind of ['vehicle', 'sold', 'universal', 'specific'] as const) {
  test(`public ${kind} detail anatomy, privacy and accessibility @critical @mobile`, async ({
    page,
  }, info) => {
    const clean = observeBrowserErrors(page);
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/')) requests.push(request.url());
    });
    const part = kind === 'universal' || kind === 'specific';
    await page.goto(`${part ? '/parts' : '/listings'}/${detailIds[kind]}`);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toContainText(`UI5 ${kind}`);
    await expect(page).toHaveTitle(/UI5 .*Automotive Marketplace/);
    await expect(page.locator('.detail-price')).toContainText('EUR');
    const document = await page.content();
    expect(document).not.toMatch(
      /WBA8A9C50GK123456|12\.345678|67\.891234|seller2?@example\.test|40000000-0000-4000-8000-00000000000[16]|exactPoint|"vin"|"version"/,
    );
    expect(
      await page.evaluate(() => Reflect.get(window, 'detailUnsafe')),
    ).toBeUndefined();
    await expect(page.locator('.detail-description')).toContainText('<script>');
    if (part) {
      await expect(page.locator('.detail-price')).toContainText('/ шт.');
      await expect(page.getByText('Номер OEM', { exact: true })).toBeVisible();
      await expect(
        page.getByText('Номер производителя', { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/Указана продавцом/)).toBeVisible();
      await expect(page.locator('.detail-facts')).not.toContainText('Бренд');
      if (kind === 'specific')
        await expect(page.locator('.detail-fitments ul ul li')).toHaveCount(50);
      else
        await expect(
          page.getByText('Универсальная запчасть', { exact: true }),
        ).toBeVisible();
    } else {
      await expect(page.locator('.detail-facts')).toContainText(
        'Автоматическая',
      );
      await expect(
        page.getByRole('heading', { name: 'Характеристики автомобиля' }),
      ).toBeVisible();
    }
    if (kind === 'sold') {
      await expect(
        page.getByRole('button', { name: 'Объявление продано', exact: true }),
      ).toBeDisabled();
      await expect(
        page.getByRole('link', { name: 'Написать продавцу' }),
      ).toHaveCount(0);
    } else
      await expect(
        page.getByRole('link', { name: 'Написать продавцу' }),
      ).toHaveAttribute('href', /\/login\?returnTo=/);
    if (kind === 'sold' || kind === 'universal')
      await expect(page.getByText('Фотографии отсутствуют.')).toBeVisible();
    if (kind === 'vehicle')
      await expect(
        page.getByRole('link', { name: 'Посмотреть область на карте' }),
      ).toHaveAttribute('href', /mapLat=52.3700/);
    else
      await expect(
        page.getByRole('link', { name: 'Посмотреть область на карте' }),
      ).toHaveCount(0);
    expect(
      requests.filter((url) => /\/api\/v1\/(parts\/)?listings\//.test(url)),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
    await accessible(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath(`detail-${kind}.png`),
      fullPage: true,
    });
    clean();
  });
}
test('gallery thumbnail, keyboard, image failure and mobile scroll @critical @mobile', async ({
  page,
}, info) => {
  const clean = observeBrowserErrors(page);
  await page.goto(`/listings/${detailIds.vehicle}`);
  const strip = page.locator('.detail-gallery-strip');
  const counter = page
    .getByRole('region', { name: 'Фотографии автомобиля' })
    .locator('.detail-photo-counter');
  await expect(counter).toHaveText('1 / 8');
  await page
    .getByRole('button', { name: 'Следующее фото', exact: true })
    .click();
  await expect(counter).toHaveText('2 / 8');
  await strip.focus();
  await page.keyboard.press('End');
  await expect(counter).toHaveText('8 / 8');
  await page.keyboard.press('Home');
  await expect(counter).toHaveText('1 / 8');
  if (!info.project.name.startsWith('mobile')) {
    await page
      .getByRole('button', { name: 'Показать фото 3', exact: true })
      .click();
    await expect(
      page.getByRole('button', { name: 'Показать фото 3', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
  } else {
    await strip.evaluate((el) =>
      el.scrollTo({ left: el.clientWidth * 3, behavior: 'instant' }),
    );
    await expect(counter).toHaveText('4 / 8');
  }
  await page.route('**/variants/ui5/**', (route) =>
    route.fulfill({ contentType: 'image/webp', body: 'invalid image' }),
  );
  await page.reload();
  await expect(strip.locator('.detail-image-fallback').first()).toBeVisible();
  await page.screenshot({ path: info.outputPath('detail-image-error.png') });
  clean();
});
test('buyer reuses conversation, favorite state and safe contact failure @critical', async ({
  page,
}) => {
  await login(page, users.buyer);
  const clean = observeBrowserErrors(page);
  const path = '/listings/60000000-0000-4000-8000-000000000001';
  await page.goto(path);
  // UI-3 deliberately has no membership GET on detail: an unknown favorite
  // uses the existing idempotent add, then the shared store tracks the result.
  await page
    .getByRole('button', { name: 'Добавить в избранное', exact: true })
    .click();
  const favorite = page.getByRole('button', {
    name: 'Удалить из избранного',
    exact: true,
  });
  await expect(favorite).toBeVisible();
  await favorite.click();
  await page
    .getByRole('button', { name: 'Добавить в избранное', exact: true })
    .click();
  await expect(favorite).toBeVisible();
  await page
    .getByRole('button', { name: 'Написать продавцу', exact: true })
    .click();
  await expect(page).toHaveURL(
    '/account/messages/70000000-0000-4000-8000-000000000001',
  );
  // Wait for chat reconciliation before leaving: URL changes before its reads
  // finish. This also asserts that the reused conversation is actually usable.
  await expect(
    page.getByRole('heading', { level: 2, name: 'BMW 3 Series — Amsterdam' }),
  ).toBeVisible();
  await expect(page.getByLabel('Сообщение', { exact: true })).toBeEnabled();
  await page.goto(path);
  await page.route('**/api/v1/conversations', (route) =>
    route.fulfill({ status: 200, json: {} }),
  );
  await page
    .getByRole('button', { name: 'Написать продавцу', exact: true })
    .click();
  await expect(
    page.getByText('Не удалось открыть чат. Попробуйте ещё раз.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'BMW 3 Series — Amsterdam' }),
  ).toBeVisible();
  clean();
});
test('owner receives existing management action without self-chat @critical', async ({
  page,
}) => {
  await login(page, users.seller);
  const clean = observeBrowserErrors(page);
  await page.goto('/listings/60000000-0000-4000-8000-000000000001');
  await expect(
    page.getByRole('link', { name: 'Управлять объявлением' }),
  ).toHaveAttribute(
    'href',
    '/account/listings/60000000-0000-4000-8000-000000000001',
  );
  await expect(
    page.getByRole('button', { name: 'Написать продавцу', exact: true }),
  ).toHaveCount(0);
  clean();
});
test('detail responsive matrix and unavailable listing @chromium', async ({
  page,
}, info) => {
  await page.goto(`/parts/${detailIds.specific}`);
  await expect(
    page.getByRole('link', { name: 'Написать продавцу' }),
  ).toBeVisible();
  for (const width of [320, 375, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
      `overflow ${width}`,
    ).toBeLessThanOrEqual(1);
    const location = page
      .locator('section[aria-labelledby="detail-location"]')
      .first();
    await location.evaluate((element) =>
      element.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
    await expect(location).toBeInViewport();
    if (width < 768) {
      const bottom = await location.evaluate(
        (element) => element.getBoundingClientRect().bottom,
      );
      const actionsTop = await page
        .locator('.detail-actions')
        .evaluate((element) => element.getBoundingClientRect().top);
      expect(bottom).toBeLessThanOrEqual(actionsTop);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: info.outputPath(`detail-width-${width}.png`),
    });
  }
  await page.goto('/parts/ffffffff-ffff-4fff-8fff-ffffffffffff');
  await expect(
    page.getByRole('heading', { name: 'Объявление недоступно' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Написать продавцу' }),
  ).toHaveCount(0);
});

test('browser Back restores the canonical filtered search URL @critical', async ({
  page,
}) => {
  const clean = observeBrowserErrors(page);
  await page.goto('/cars?yearFrom=2020&sort=year_desc&view=list');
  await page.locator('.result-card h2 a').first().click();
  await expect(page).toHaveURL(/\/listings\//);
  await expect(page.locator('.detail-price')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/yearFrom=2020/);
  await expect(page).toHaveURL(/sort=year_desc/);
  await expect(page.getByLabel('Порядок выдачи')).toHaveValue('year_desc');
  await expect(page.locator('.result-card').first()).toBeVisible();
  clean();
});
