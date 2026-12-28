import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { login, observeBrowserErrors, users } from './helpers';
import { detailDatabase, resetDetailLoginIpBudget } from './detail-fixture';

let accountEmail: string;
let conversationId: string;
test.beforeAll(async ({ browserName }, info) => {
  void browserName;
  await resetDetailLoginIpBudget();
  accountEmail = `ui7-account-${info.project.name.replace(/[^a-z0-9]/gi, '-')}@example.test`;
  const db = await detailDatabase();
  try {
    await db.query('BEGIN');
    await db.query(
      `INSERT INTO users(id,email_normalized,display_name,status,email_verified_at)
       VALUES($1,$2,'UI7 buyer','ACTIVE',CURRENT_TIMESTAMP)
       ON CONFLICT(email_normalized) DO NOTHING`,
      [randomUUID(), accountEmail],
    );
    const result = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE email_normalized=$1',
      [accountEmail],
    );
    const buyerId = result.rows[0]?.id;
    if (!buyerId) throw new Error('UI7 fixture buyer missing');
    const sellerResult = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE email_normalized=$1',
      [users.seller],
    );
    const sellerId = sellerResult.rows[0]?.id;
    if (!sellerId) throw new Error('UI7 fixture seller missing');
    await db.query(
      `INSERT INTO user_credentials(user_id,password_hash)
       SELECT $1, credential.password_hash FROM user_credentials credential
       JOIN users account ON account.id=credential.user_id
       WHERE account.email_normalized=$2 ON CONFLICT(user_id) DO NOTHING`,
      [buyerId, users.buyer],
    );
    await db.query(
      "INSERT INTO user_roles(user_id,role) VALUES($1,'USER') ON CONFLICT DO NOTHING",
      [buyerId],
    );
    const previous = await db.query<{ id: string }>(
      `SELECT id FROM conversations WHERE listing_id=$1 AND buyer_id=$2`,
      ['60000000-0000-4000-8000-000000000001', buyerId],
    );
    conversationId = previous.rows[0]?.id ?? randomUUID();
    if (!previous.rows.length) {
      await db.query(
        `INSERT INTO conversations(id,listing_id,buyer_id,last_message_at)
         VALUES($1,$2,$3,CURRENT_TIMESTAMP)`,
        [conversationId, '60000000-0000-4000-8000-000000000001', buyerId],
      );
      await db.query(
        `INSERT INTO conversation_participants(conversation_id,user_id)
         VALUES($1,$2),($1,$3)`,
        [conversationId, sellerId, buyerId],
      );
      const messageId = randomUUID();
      await db.query(
        `INSERT INTO messages(id,conversation_id,sender_id,client_message_id,body)
         VALUES($1,$2,$3,$1,'Is this vehicle available?')`,
        [messageId, conversationId, buyerId],
      );
      const replyId = randomUUID();
      await db.query(
        `INSERT INTO messages(id,conversation_id,sender_id,client_message_id,body)
         VALUES($1,$2,$3,$1,'Yes, it is available.')`,
        [replyId, conversationId, sellerId],
      );
      await db.query(
        `INSERT INTO notifications(user_id,type,payload) VALUES($1,'NEW_MESSAGE',$2)`,
        [buyerId, { schemaVersion: 1, conversationId, messageId: replyId }],
      );
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
});

async function checkAccountSurface(page: Page) {
  await expect(page.locator('main h1')).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  const result = await new AxeBuilder({ page }).include('main').analyze();
  expect(
    result.violations.filter(
      (row) => row.impact === 'serious' || row.impact === 'critical',
    ),
  ).toEqual([]);
}

test('account navigation, conversation and settings stay usable @critical @mobile', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  // The isolated E2E stack serves Next directly. Its WebSocket upgrade is
  // exercised separately by the production proxy journey.
  await page.routeWebSocket('**/socket.io/**', (socket) => {
    socket.send(
      '0{"sid":"ui-account","upgrades":[],"pingInterval":25000,"pingTimeout":20000}',
    );
    socket.onMessage((message) => {
      if (String(message).startsWith('40/realtime,'))
        socket.send('40/realtime,{"sid":"ui-account"}');
      else if (message === '2') socket.send('3');
    });
  });
  await login(page, accountEmail);
  const assertClean = observeBrowserErrors(page);
  const nav = page.getByRole('navigation', { name: 'Разделы аккаунта' });
  await expect(nav.getByRole('link', { name: 'Обзор' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(
    page.getByRole('heading', { name: 'Личный кабинет' }),
  ).toBeVisible();
  await checkAccountSurface(page);
  await page.screenshot({ path: info.outputPath('account-overview.png') });

  await nav.getByRole('link', { name: /Сообщения/ }).click();
  await expect(page).toHaveURL(/\/account\/messages$/);
  await expect(nav.getByRole('link', { name: /Сообщения/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const thread = page.locator(`a[href="/account/messages/${conversationId}"]`);
  await expect(thread).toContainText('BMW 3 Series — Amsterdam');
  await checkAccountSurface(page);
  await page.screenshot({ path: info.outputPath('account-inbox.png') });
  await thread.click();
  await expect(page).toHaveURL(/\/account\/messages\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel('История сообщений')).toContainText(
    'Is this vehicle available?',
  );
  await expect(page.getByLabel('Сообщение')).toBeEnabled();
  await expect(
    nav.getByRole('link', { name: 'Сообщения', exact: true }),
  ).toBeVisible();
  await checkAccountSurface(page);
  await page.screenshot({ path: info.outputPath('account-conversation.png') });
  const draft = `UI7 conversation ${info.project.name}`;
  const sent = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/me/conversations/${conversationId}/messages`),
  );
  await page.getByLabel('Сообщение').fill(draft);
  await page.getByLabel('Сообщение').press('Enter');
  expect((await sent).ok()).toBe(true);
  await expect(
    page.getByLabel('История сообщений').getByText(draft),
  ).toHaveCount(1);
  await page.reload();
  await expect(
    page.getByLabel('История сообщений').getByText(draft),
  ).toHaveCount(1);

  await nav.getByRole('link', { name: /Уведомления/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Уведомления' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Новое сообщение' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Отметить прочитанным' }).click();
  await expect(
    page.getByRole('button', { name: 'Отметить прочитанным' }),
  ).toHaveCount(0);
  await expect(
    nav.getByRole('link', { name: 'Уведомления', exact: true }),
  ).toBeVisible();
  await checkAccountSurface(page);
  await page.screenshot({ path: info.outputPath('account-notifications.png') });
  await nav.getByRole('link', { name: 'Письма о событиях' }).click();
  await expect(
    page.getByRole('heading', { name: 'Письма о событиях' }).last(),
  ).toBeVisible();
  await expect(
    page.getByRole('switch', { name: 'Новые сообщения' }),
  ).toBeVisible();
  await expect(page.getByText(/обязательны и не отключаются/)).toBeVisible();
  const preference = page.getByRole('switch', { name: 'Новые сообщения' });
  const before = await preference.isChecked();
  await preference.click();
  await expect(
    page.getByRole('button', { name: 'Сохранить настройки' }),
  ).toBeEnabled();
  await page.getByRole('button', { name: 'Сохранить настройки' }).click();
  await expect(page.getByText('Настройки писем сохранены.')).toBeVisible();
  await checkAccountSurface(page);
  await page.reload();
  await expect(preference).toBeChecked({ checked: !before });

  await nav.getByRole('link', { name: 'Профиль' }).click();
  const displayName = `UI7 ${info.project.name}`;
  await page.getByLabel('Отображаемое имя').fill(displayName);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByText('Профиль сохранён.')).toBeVisible();
  if (info.project.name.startsWith('mobile')) {
    await page.getByRole('button', { name: 'Открыть меню' }).click();
    await expect(
      page.getByRole('navigation', { name: 'Мобильная навигация' }),
    ).toContainText(displayName);
    await page.keyboard.press('Escape');
  } else
    await expect(
      page.getByRole('navigation', { name: 'Личный раздел' }),
    ).toContainText(displayName);
  await checkAccountSurface(page);
  await nav.getByRole('link', { name: 'Безопасность' }).click();
  await expect(page.getByText('Текущий сеанс')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Завершить остальные сеансы' }),
  ).toBeVisible();
  await checkAccountSurface(page);
  await page.screenshot({
    path: info.outputPath('account-security.png'),
    fullPage: true,
  });
  assertClean();
});
