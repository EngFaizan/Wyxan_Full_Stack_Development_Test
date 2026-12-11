import { defineConfig, devices } from '@playwright/test';

/*
 * Browser tests run against their own copy of everything, so they never touch
 * the data you browse with and can run while "pnpm dev" is up:
 *   API  http://localhost:4100  database smallweb_e2e, emptied and seeded fresh each run
 *   web  http://localhost:3100  a production build in .next-e2e
 * MongoDB itself is the docker compose one (docker compose up -d).
 */
const API_PORT = 4100;
const WEB_PORT = 3100;
const MONGO = process.env.MONGO_E2E_URL ?? 'mongodb://localhost:27017/smallweb_e2e';

const API_URL = `http://localhost:${API_PORT}`;

export default defineConfig({
  testDir: './e2e',
  // One browser at a time: the tests share one seeded database and read its history.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    viewport: { width: 1280, height: 600 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // channel 'chromium': the full browser in its new headless mode (what people actually run),
      // rather than the separate headless shell.
      use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1280, height: 600 } },
    },
  ],
  webServer: [
    {
      name: 'api',
      cwd: '../api',
      command: 'pnpm build:e2e && pnpm start:e2e',
      url: `${API_URL}/people`,
      env: { MONGO_URL: MONGO, PORT: String(API_PORT), WEB_ORIGIN: `http://localhost:${WEB_PORT}` },
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      name: 'web',
      command: `pnpm exec next build && pnpm exec next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}`,
      env: { NEXT_DIST_DIR: '.next-e2e', NEXT_PUBLIC_API_URL: API_URL },
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
