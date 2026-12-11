import { expect, test } from '@playwright/test';
import {
  addressBar,
  API_URL,
  back,
  clickLinkInFrame,
  forward,
  frameContent,
  open,
  publishViaApi,
  scrollTo,
  scrollY,
  shows,
  typeAddress,
  uniqueAddress,
} from './support';

const longPage = (version: string) =>
  `<title>Restore check</title><h1>Restore check (${version})</h1>` +
  Array.from({ length: 60 }, (_, i) =>
    i === 30
      ? `<p>Halfway: <a href="tidepool.zz">go to the tide pool</a>.</p>`
      : `<p>Paragraph ${i + 1} of the ${version}, long enough that the page has to scroll.</p>`,
  ).join('');

test('a page gone back to is the page that was left: same version, same spot', async ({ page, request }) => {
  const address = uniqueAddress('restore');
  await publishViaApi(request, address, longPage('first version'));
  await open(page);

  await typeAddress(page, address);
  await shows(page, 'Restore check');
  const y = await scrollTo(page, 0.5);
  await clickLinkInFrame(page, 'tidepool.zz');
  await shows(page, 'The Tide Pool');
  expect(await scrollY(page)).toBe(0); // a new page starts at the top

  // The author publishes again while we are away.
  await publishViaApi(request, address, longPage('second version'));

  await back(page);
  await expect(frameContent(page).getByRole('heading')).toHaveText('Restore check (first version)');
  await expect.poll(() => scrollY(page)).toBe(y);

  // A fresh visit shows the new version.
  await forward(page);
  await shows(page, 'The Tide Pool');
  await typeAddress(page, address);
  await expect(frameContent(page).getByRole('heading')).toHaveText('Restore check (second version)');

  // Going back past it still reaches the version first seen, even after reloading the tab,
  // when the page has to be fetched again by its pinned revision.
  await back(page);
  await back(page);
  await expect(addressBar(page)).toHaveValue(address);
  await page.reload();
  await expect(frameContent(page).getByRole('heading')).toHaveText('Restore check (first version)');
  await expect(page.getByRole('note')).toContainText('newer one');
  await expect.poll(() => scrollY(page)).toBe(y);

  // "Show the latest" moves this entry on to the new version.
  await page.getByRole('button', { name: 'Show the latest' }).click();
  await expect(frameContent(page).getByRole('heading')).toHaveText('Restore check (second version)');
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('slow responses never show a stale page', async ({ page }) => {
  await open(page);
  // Hold Salt Marsh's answer back; Garden Wall answers at once.
  await page.route(`${API_URL}/sites/saltmarsh.zz*`, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });

  await typeAddress(page, 'saltmarsh.zz'); // slow
  await typeAddress(page, 'gardenwall.zz'); // fast, and now the current page
  await shows(page, 'The Garden Wall');
  await page.waitForTimeout(2000); // the slow answer lands now
  await expect(page.locator('main > iframe')).toHaveAttribute('title', 'The Garden Wall');
  await expect(addressBar(page)).toHaveValue('gardenwall.zz');

  // Its late answer was kept for its own entry: going back is instant.
  let fetched = 0;
  page.on('request', (r) => {
    if (r.url().startsWith(`${API_URL}/sites/`)) fetched++;
  });
  await back(page);
  await shows(page, 'The Salt Marsh');
  expect(fetched).toBe(0);
});

test('rapid clicking ends on the last page asked for', async ({ page }) => {
  await open(page);
  const addresses = ['starcharts.zz', 'nightmarket.zz', 'tidepool.zz', 'harbourlights.zz', 'ferryman.zz'];
  await page.route(`${API_URL}/sites/**`, async (route) => {
    await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 700)));
    await route.continue();
  });
  for (const a of addresses) await typeAddress(page, a);
  await shows(page, 'The Ferryman');
  await page.waitForTimeout(1000);
  await expect(page.locator('main > iframe')).toHaveAttribute('title', 'The Ferryman');
});
