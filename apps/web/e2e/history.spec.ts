import { expect, test } from '@playwright/test';
import { addressBar, API_URL, back, open, PEOPLE, typeAddress } from './support';

const rows = (page: import('@playwright/test').Page) => page.locator('main ol li button');

test('the person who has been nearly everywhere can scroll through an hour of history', async ({ page, request }) => {
  await open(page, 'dev');
  let pages = 0;
  page.on('request', (r) => {
    if (r.url().includes('/history?')) pages++;
  });
  await typeAddress(page, 'about:history');
  await expect(rows(page).first()).toBeVisible();

  // Scroll until everything has loaded (10 at a time, as the bottom comes into view).
  while (!(await page.getByText('That’s everything').isVisible())) {
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(150);
  }
  const all = await (await request.get(`${API_URL}/people/${PEOPLE.dev}/history?limit=100`)).json();
  await expect(rows(page)).toHaveCount(all.items.length);
  expect(all.items.length).toBeGreaterThanOrEqual(19);
  expect(pages).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('heading', { level: 2, name: /2 November 2026/ })).toBeVisible();

  // The seeded hour: first and last visit 58 minutes apart.
  const seeded = all.items.filter((i: { at: string }) => i.at.startsWith('2026-11-02'));
  const span = Date.parse(seeded[0].at) - Date.parse(seeded.at(-1).at);
  expect(span).toBeGreaterThanOrEqual(55 * 60_000);
  expect(span).toBeLessThanOrEqual(60 * 60_000);

  // Visits to addresses with nothing there are greyed out.
  const missing = rows(page).filter({ hasText: 'No such address' });
  expect(await missing.count()).toBeGreaterThan(0);
  await expect(missing.first()).toHaveClass(/opacity-50/);
});

test('jumping from history opens the site and adds a visit', async ({ page, request }) => {
  await open(page, 'dev');
  await typeAddress(page, 'about:history');
  const target = rows(page).filter({ hasText: 'starcharts.zz' }).first();
  await target.click();
  await expect(addressBar(page)).toHaveValue('starcharts.zz');
  await expect(page.locator('main > iframe')).toHaveAttribute('title', 'Star Charts');

  await expect
    .poll(async () => (await (await request.get(`${API_URL}/people/${PEOPLE.dev}/history?limit=1`)).json()).items[0])
    .toMatchObject({ address: 'starcharts.zz', via: 'history', found: true });

  // Back shows History as it was left; a fresh visit lists the new visit first.
  await back(page);
  await expect(addressBar(page)).toHaveValue('about:history');
  await typeAddress(page, 'about:history');
  await expect(rows(page).first()).toContainText('starcharts.zz');
  await expect(rows(page).first()).toContainText('from history');
});

test('switching person keeps back/forward; history follows the person', async ({ page }) => {
  await open(page, 'dev');
  await typeAddress(page, 'tidepool.zz');
  await expect(page.locator('main > iframe')).toHaveAttribute('title', 'The Tide Pool');
  await page.getByLabel('Browsing as').selectOption(PEOPLE.eli);
  await expect(page.getByRole('button', { name: /^Back/ })).toBeEnabled();
  await typeAddress(page, 'nightmarket.zz');
  await expect(page.locator('main > iframe')).toHaveAttribute('title', 'The Night Market');
  await typeAddress(page, 'about:history');
  await expect(rows(page).first()).toContainText('nightmarket.zz');
});
