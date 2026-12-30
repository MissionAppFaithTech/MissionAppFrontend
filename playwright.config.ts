import { defineConfig, devices } from '@playwright/test';
import {
  SESSION_ACTION_ACTIVE_KID,
  SESSION_ACTION_KEYS_JSON,
  SESSION_COOKIE_ACTIVE_KID,
  SESSION_COOKIE_KEYS_JSON,
} from './e2e/support/session-keys';

/** Google Chrome by default; `PW_BUNDLED_CHROMIUM=1` uses Playwright's Chromium where Chrome is not installed. */
const chromeChannel = process.env.PW_BUNDLED_CHROMIUM ? {} : { channel: 'chrome' };

const webPort = process.env.E2E_WEB_PORT || '3000';
const webUrl = process.env.BASE_URL || `http://localhost:${webPort}`;

const mockApiPort = process.env.E2E_MOCK_API_PORT || '3335';
const mockApiUrl = `http://localhost:${mockApiPort}`;
const replayStorePort = String(Number(mockApiPort) + 10);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 60000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: webUrl,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...chromeChannel,
      },
    },
    {
      name: 'Mobile Chrome',
      use: {
        ...devices['Pixel 5'],
        ...chromeChannel,
      },
    },
  ],
  webServer: [
    {
      // Fake backend for the server-rendered reads (ADR-0005). Its own port, so
      // the suite never reaches a real API.
      command: 'node e2e/support/mock-api.mjs',
      url: `${mockApiUrl}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30 * 1000,
      env: { E2E_MOCK_API_PORT: mockApiPort, E2E_REPLAY_STORE_PORT: replayStorePort },
    },
    {
      command: `pnpm start -p ${webPort}`,
      url: webUrl,
      reuseExistingServer: !process.env.E2E_WEB_PORT,
      timeout: 120 * 1000,
      env: {
        PATH: `${process.env.HOME}/.nvm/versions/node/v24.19.0/bin:${process.env.PATH}`,
        API_URL: mockApiUrl,
        // Photos go to the fake backend, or to an address that the specs answer for.
        MEDIA_ORIGINS: `http://localhost:${mockApiPort} https://storage.e2e.test`,
        SESSION_COOKIE_KEYS_JSON,
        SESSION_COOKIE_ACTIVE_KID,
        SESSION_ACTION_KEYS_JSON,
        SESSION_ACTION_ACTIVE_KID,
        REPLAY_STORE_URL: `redis://127.0.0.1:${replayStorePort}`,
        SITE_ORIGIN: webUrl,
      },
    },
  ],
});
