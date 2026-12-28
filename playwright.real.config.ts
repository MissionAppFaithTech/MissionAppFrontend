import { defineConfig, devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { BACKEND_PORT, FRONTEND_PORT, backendEnvFile } from './e2e-real/support/stack.mjs';

/**
 * E2E against the REAL backend and database (`pnpm test:e2e:real`): an isolated
 * backend (port 3334, database `app_e2e` recreated per run, Redis db 2,
 * search indexes `e2e_*`, its own queue workers) and `next start` on 3100 pointing at it. Run `pnpm build`
 * first and keep the backend infra up (`just up`). The fake-API suite
 * (`playwright.config.ts`) stays the CI gate.
 */
const chromeChannel = process.env.PW_BUNDLED_CHROMIUM ? {} : { channel: 'chrome' };
const apiUrl = `http://127.0.0.1:${BACKEND_PORT}`;
const webUrl = `http://localhost:${FRONTEND_PORT}`;

// A key of this run only. In the environment, so that the tests' own processes get it too.
process.env.E2E_COOKIE_KEY ??= randomBytes(32).toString('base64url');
process.env.SESSION_COOKIE_KEYS_JSON = JSON.stringify({ e2e: process.env.E2E_COOKIE_KEY });
process.env.SESSION_COOKIE_ACTIVE_KID = 'e2e';

export default defineConfig({
  testDir: './e2e-real',
  fullyParallel: true,
  timeout: 60000,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-real' }]],
  globalTeardown: './e2e-real/support/global-teardown.ts',
  use: {
    baseURL: webUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], ...chromeChannel } },
    { name: 'Mobile Chrome', use: { ...devices['Pixel 5'], ...chromeChannel } },
  ],
  webServer: [
    {
      command: 'node e2e-real/support/start-backend.mjs',
      url: `${apiUrl}/`,
      // NOTE: always a fresh backend, so the database is recreated every run
      reuseExistingServer: false,
      timeout: 180 * 1000,
      // On GitHub the log is the only way to see why the API did not start.
      stdout: process.env.CI ? 'pipe' : 'ignore',
    },
    {
      command: `pnpm start -p ${FRONTEND_PORT}`,
      url: webUrl,
      reuseExistingServer: false,
      timeout: 120 * 1000,
      env: {
        API_URL: apiUrl,
        // Same secret on both sides (ADR-0032), read from the backend `.env`.
        BFF_SHARED_SECRET: backendEnvFile().BFF_SHARED_SECRET ?? '',
        SESSION_COOKIE_KEYS_JSON: process.env.SESSION_COOKIE_KEYS_JSON,
        SESSION_COOKIE_ACTIVE_KID: process.env.SESSION_COOKIE_ACTIVE_KID,
      },
    },
  ],
});
