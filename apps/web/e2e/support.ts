import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** The test API (see playwright.config.ts): its own database, seeded fresh for each run. */
export const API_URL = 'http://localhost:4100';

/** Seeded people (apps/api/src/seed/seed.data.ts). */
export const PEOPLE = {
  ada: '000000000000000000000001', // author: tidepool, saltmarsh, gardenwall
  ben: '000000000000000000000002', // author
  cleo: '000000000000000000000003', // both
  dev: '000000000000000000000004', // reader who has been nearly everywhere
  eli: '000000000000000000000005', // both: trapdoor
} as const;

export const addressBar = (page: Page) => page.getByLabel('Address', { exact: true });
export const backButton = (page: Page) => page.getByRole('button', { name: /^Back/ });
export const forwardButton = (page: Page) => page.getByRole('button', { name: /^Forward/ });
/** The frame a site is shown in (not the publish preview, which sits deeper). */
export const siteFrame = (page: Page) => page.locator('main > iframe');
export const frameContent = (page: Page) => page.frameLocator('main > iframe');

/** Opens the browser fresh and chooses who is browsing. */
export async function open(page: Page, person: keyof typeof PEOPLE = 'ada') {
  await page.goto('/');
  const picker = page.getByLabel('Browsing as');
  await expect(picker.locator('option')).toHaveCount(5);
  await picker.selectOption(PEOPLE[person]);
  await expect(page.getByRole('heading', { name: 'The Small Web' })).toBeVisible();
}

export async function typeAddress(page: Page, text: string) {
  const bar = addressBar(page);
  await bar.fill(text);
  await bar.press('Enter');
}

/** Waits until the site with this title is showing and its page has rendered in the frame. */
export async function shows(page: Page, title: string) {
  await expect(siteFrame(page)).toHaveAttribute('title', title);
  await expect(frameContent(page).locator('body')).not.toBeEmpty();
}

export async function clickLinkInFrame(page: Page, address: string) {
  await frameContent(page).locator(`a[data-addr="${address}"]`).first().click();
  await expect(addressBar(page)).toHaveValue(address);
}

export const back = async (page: Page) => backButton(page).click();
export const forward = async (page: Page) => forwardButton(page).click();
export const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** Scrolls the browser page to a fraction of what it can scroll; returns where it ended up. */
export async function scrollTo(page: Page, fraction: number): Promise<number> {
  const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(max, 'page should be long enough to scroll').toBeGreaterThan(50);
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(max * fraction));
  await expect.poll(() => scrollY(page)).toBe(Math.round(max * fraction));
  return Math.round(max * fraction);
}

/** Publishes straight through the API, as a given author. */
export async function publishViaApi(request: APIRequestContext, address: string, html: string, author: keyof typeof PEOPLE = 'ada') {
  const res = await request.post(`${API_URL}/sites`, { data: { address, authorId: PEOPLE[author], html } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { address: string; revisionId: string; created: boolean };
}

/** A unique .zz address for this run, so tests never collide with each other or the seed. */
export const uniqueAddress = (prefix: string) => `${prefix}-${Date.now().toString(36)}.zz`;
