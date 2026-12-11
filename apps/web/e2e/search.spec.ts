import { expect, test } from '@playwright/test';
import { addressBar, API_URL, back, open, scrollTo, scrollY, shows, typeAddress } from './support';

const results = (page: import('@playwright/test').Page) => page.locator('main ol li button');

test('a word only in body text finds the right page', async ({ page }) => {
  await open(page);
  await typeAddress(page, 'anemones'); // in The Tide Pool's prose, not in any title
  await expect(addressBar(page)).toHaveValue('about:search?q=anemones');
  await expect(results(page)).toHaveCount(1);
  await expect(results(page).first()).toContainText('tidepool.zz');
  await expect(results(page).first().locator('mark')).toContainText(['anemones']);
});

test('shared words are ranked, title matches first', async ({ page, request }) => {
  await open(page);
  await typeAddress(page, 'lantern');
  const api = await (await request.get(`${API_URL}/search?q=lantern`)).json();
  expect(api.hits.length).toBeGreaterThanOrEqual(4);
  await expect(results(page)).toHaveCount(api.hits.length);
  await expect(results(page).first()).toContainText('lanternmakers.zz');
  const shown = await results(page).locator('span.font-mono').allTextContents();
  expect(shown).toEqual(api.hits.map((h: { address: string }) => h.address));
});

test('search, open a result, Back returns to the results at the same scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 });
  await open(page);
  await typeAddress(page, 'lantern');
  await expect(results(page).first()).toBeVisible();
  const count = await results(page).count();
  const y = await scrollTo(page, 0.6);

  let searches = 0;
  page.on('request', (r) => {
    if (r.url().startsWith(`${API_URL}/search`)) searches++;
  });
  await results(page).nth(2).click();
  await expect(page.locator('main > iframe')).toBeVisible();
  const opened = await addressBar(page).inputValue();
  expect(opened).toMatch(/\.zz$/);

  await back(page);
  await expect(addressBar(page)).toHaveValue('about:search?q=lantern');
  await expect(results(page)).toHaveCount(count);
  await expect.poll(() => scrollY(page)).toBe(y);
  expect(searches).toBe(0); // shown as it was left, not searched again
});

test('nothing found offers to publish', async ({ page }) => {
  await open(page);
  await typeAddress(page, 'zzqxvy');
  await expect(page.getByText('Nothing on the small web mentions')).toBeVisible();
  await page.getByRole('button', { name: /Publish/ }).last().click();
  await expect(addressBar(page)).toHaveValue('about:publish');
});

test('a query is only ever text', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await open(page);
  await typeAddress(page, '<img src=x onerror=alert(1)> tide');
  await expect(page.locator('main q').first()).toHaveText('<img src=x onerror=alert(1)> tide');
  await expect(results(page).first()).toBeVisible();
  await expect(page.locator('main img')).toHaveCount(0);
  expect(dialogs).toEqual([]);
  await results(page).first().click();
  await shows(page, 'The Tide Pool');
});
