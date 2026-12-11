import { expect, test } from '@playwright/test';
import { addressBar, API_URL, open, PEOPLE, shows, typeAddress, uniqueAddress } from './support';

const field = (page: import('@playwright/test').Page, name: string) => page.locator(`main [name=${name}]`);

test('publish a new site: visible and searchable; publishing again adds a revision', async ({ page, request }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  const address = uniqueAddress('published');
  const word = `quokka${Date.now().toString(36)}`;
  await open(page, 'ada');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(addressBar(page)).toHaveValue('about:publish');

  await field(page, 'address').fill(address);
  await expect(page.getByTestId('address-help')).toHaveText(`${address} is free.`);
  await field(page, 'html').fill(
    `<title>Published by a test</title><h1>Published by a test</h1><p>The ${word} lives here.</p><script>alert('draft')</script>`,
  );
  // the live preview, in the sandboxed frame; the draft's script does not run
  await expect(page.frameLocator('main iframe').getByText(`The ${word} lives here.`)).toBeVisible();
  expect(dialogs).toEqual([]);

  await page.getByRole('button', { name: 'Publish', exact: true }).last().click();
  await expect(addressBar(page)).toHaveValue(address);
  await shows(page, 'Published by a test');
  const v1 = await (await request.get(`${API_URL}/sites/${address}`)).json();
  expect(v1.safeHtml).not.toContain('<script');
  const found = await (await request.get(`${API_URL}/search?q=${word}`)).json();
  expect(found.hits.map((h: { address: string }) => h.address)).toEqual([address]);

  // again, starting from the current version
  await typeAddress(page, `about:publish?address=${address}`);
  await expect(page.getByTestId('address-help')).toContainText('publishing adds a new version');
  await page.getByRole('button', { name: 'Start from the current version' }).click();
  await expect(field(page, 'html')).toHaveValue(/lives here/);
  await field(page, 'html').fill('<title>Published by a test</title><h1>Version two</h1><p>Rewritten.</p>');
  await page.getByRole('button', { name: 'Publish new version' }).click();
  await expect(addressBar(page)).toHaveValue(address);
  await expect(page.frameLocator('main > iframe').getByRole('heading')).toHaveText('Version two');

  const v2 = await (await request.get(`${API_URL}/sites/${address}`)).json();
  expect(v2.revisionId).not.toBe(v1.revisionId);
  const old = await (await request.get(`${API_URL}/sites/${address}?rev=${v1.revisionId}`)).json();
  expect(old).toMatchObject({ found: true, isCurrent: false });
});

test('someone else’s address is refused clearly', async ({ page, request }) => {
  const before = await (await request.get(`${API_URL}/sites/saltmarsh.zz`)).json();
  expect(before.author.id).toBe(PEOPLE.ada);
  await open(page, 'ben');
  await typeAddress(page, 'about:publish');
  await field(page, 'html').fill('<p>Not mine to write.</p>');
  await field(page, 'author').selectOption(PEOPLE.ben);

  // the form warns before sending
  await field(page, 'address').fill('tidepool.zz');
  await expect(page.getByTestId('address-help')).toContainText('belongs to Ada');
  await expect(page.getByRole('button', { name: 'Publish', exact: true }).last()).toBeDisabled();

  // and if it is sent anyway (before the form's own check returns), the server's 409 is shown
  await field(page, 'address').fill('saltmarsh.zz');
  await page.locator('main form').evaluate((f: HTMLFormElement) => f.requestSubmit());
  await expect(page.locator('main').getByRole('alert')).toContainText('Not yours');
  const after = await (await request.get(`${API_URL}/sites/saltmarsh.zz`)).json();
  expect(after.revisionId).toBe(before.revisionId);
});

test('a reader is given an author to publish as', async ({ page }) => {
  await open(page, 'dev');
  await typeAddress(page, 'about:publish');
  await expect(field(page, 'author')).toHaveValue(PEOPLE.ada);
  await expect(page.getByText(/You are browsing as Dev, a reader/)).toBeVisible();
  await expect(field(page, 'author').locator(`option[value="${PEOPLE.dev}"]`)).toBeDisabled();
});
