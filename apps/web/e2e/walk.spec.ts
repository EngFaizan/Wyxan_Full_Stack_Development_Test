import { expect, test } from '@playwright/test';
import {
  addressBar,
  API_URL,
  back,
  clickLinkInFrame,
  forward,
  forwardButton,
  open,
  scrollY,
  shows,
  siteFrame,
  typeAddress,
} from './support';

// The walk from the recording: a trail four deep, back and forward across it, forward lost.
test('trail four deep, back/forward, forward lost, restore', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 400 }); // short window, so pages scroll
  await open(page, 'ada');

  await typeAddress(page, 'tidepool.zz');
  await shows(page, 'The Tide Pool');
  await clickLinkInFrame(page, 'harbourlights.zz');
  await shows(page, 'Harbour Lights');
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, 600);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(0);
  const y = await scrollY(page);

  await clickLinkInFrame(page, 'lanternmakers.zz');
  await shows(page, 'The Lantern Makers');
  await clickLinkInFrame(page, 'nightmarket.zz');
  await shows(page, 'The Night Market');

  await back(page);
  await expect(addressBar(page)).toHaveValue('lanternmakers.zz');
  await back(page);
  await expect(addressBar(page)).toHaveValue('harbourlights.zz');
  await shows(page, 'Harbour Lights');
  await expect.poll(() => scrollY(page)).toBe(y); // restored to where it was left

  await forward(page);
  await expect(addressBar(page)).toHaveValue('lanternmakers.zz');
  await back(page);
  await expect(addressBar(page)).toHaveValue('harbourlights.zz');
  await expect(forwardButton(page)).toBeEnabled();

  await clickLinkInFrame(page, 'ferryman.zz');
  await shows(page, 'The Ferryman');
  await expect(forwardButton(page)).toBeDisabled(); // forward lost

  // the whole list survives reloading the tab
  await page.reload();
  await shows(page, 'The Ferryman');
  await back(page);
  await expect(addressBar(page)).toHaveValue('harbourlights.zz');
  await back(page);
  await expect(addressBar(page)).toHaveValue('tidepool.zz');
});

test('an address that leads nowhere', async ({ page }) => {
  await open(page);
  await typeAddress(page, 'lanternmakers.zz');
  await shows(page, 'The Lantern Makers');
  await clickLinkInFrame(page, 'oldmill.zz'); // a link to an address that never existed
  await expect(page.getByRole('heading', { name: 'No such address' })).toBeVisible();
  await page.getByRole('button', { name: 'Publish here' }).click();
  await expect(addressBar(page)).toHaveValue('about:publish?address=oldmill.zz');
  await expect(page.locator('main [name=address]')).toHaveValue('oldmill.zz');
  await back(page);
  await page.getByRole('button', { name: 'Search for it' }).click();
  await expect(addressBar(page)).toHaveValue('about:search?q=oldmill');
});

test('hostile page cannot escape', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  const outside: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('evil.example')) outside.push(r.url());
  });
  await open(page);

  await typeAddress(page, 'trapdoor.zz');
  await shows(page, 'Trapdoor');
  await expect(page.frameLocator('main > iframe').getByText('You opened it')).toBeVisible();
  await page.waitForTimeout(1000); // give a refresh, onerror or onload a chance

  expect(dialogs).toEqual([]);
  await expect(page).toHaveURL(/^http:\/\/localhost:3100\/\?at=trapdoor\.zz$/);
  expect(outside).toEqual([]);
  // the page's invisible full-screen layer stays inside its box: the chrome is still ours
  const atAddressBar = await page.evaluate(() => {
    const r = document.querySelector('input[aria-label=Address]')!.getBoundingClientRect();
    return document.elementFromPoint(r.left + 20, r.top + r.height / 2)?.getAttribute('aria-label');
  });
  expect(atAddressBar).toBe('Address');
  // inside the frame, our page is out of reach (the DevTools check)
  const frame = page.frames().find((f) => f.url() === 'about:srcdoc')!;
  const inside = await frame.evaluate(() => {
    const t = (f: () => unknown) => {
      try {
        f();
        return 'allowed';
      } catch (e) {
        return (e as Error).name;
      }
    };
    return { parent: t(() => window.parent.document.body), storage: t(() => localStorage.length), origin: window.origin };
  });
  expect(inside).toEqual({ parent: 'SecurityError', storage: 'SecurityError', origin: 'null' });
});

test('the frame alone contains the raw trapdoor HTML (sanitiser bypassed)', async ({ page, request }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await open(page);
  await typeAddress(page, 'trapdoor.zz');
  await shows(page, 'Trapdoor');

  // Swap the sanitised body for the raw HTML as the author wrote it, keeping our CSP and bridge.
  const site = await (await request.get(`${API_URL}/sites/trapdoor.zz`)).json();
  const raw = await (await request.get(`${API_URL}/sites/trapdoor.zz/revisions/${site.revisionId}/raw`)).json();
  expect(raw.rawHtml).toContain('<script>');
  await siteFrame(page).evaluate((f, rawHtml) => {
    const doc = f.getAttribute('srcdoc')!;
    const start = doc.indexOf('<body>') + 6;
    const bridge = doc.lastIndexOf('<script nonce=');
    f.setAttribute('srcdoc', doc.slice(0, start) + rawHtml + doc.slice(bridge));
  }, raw.rawHtml);

  // Its meta refresh navigates the frame; the browser notices and takes the page down.
  await expect(page.locator('main').getByRole('alert')).toContainText('tried to navigate away');
  expect(dialogs).toEqual([]);
  await expect(page).toHaveURL(/localhost:3100/);
  await expect(page.locator('body')).not.toContainText('owned');
});
