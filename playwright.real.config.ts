import { defineConfig, devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { API_PROXY_PORT, STORAGE_HTTPS_PORT } from './e2e-real/support/faults.mjs';
import { certificateFile, makeCertificate } from './e2e-real/support/https-proxy.mjs';
import {
  BACKEND_PORT,
  FRONTEND_PORT,
  backendEnvFile,
  replayStoreUrl,
} from './e2e-real/support/stack.mjs';

/**
 * E2E against the REAL backend and database (`pnpm test:e2e:real`): an isolated
 * backend (port 3334, database `app_e2e` recreated per run, Redis db 2,
 * search indexes `e2e_*`, its own queue workers) and `next start` on 3100 pointing at it. Run `pnpm build`
 * first and keep the backend infra up (`just up`). The fake-API suite
 * (`playwright.config.ts`) stays the CI gate.
 */
const chromeChannel = process.env.PW_BUNDLED_CHROMIUM ? {} : { channel: 'chrome' };
const desktop = { ...devices['Desktop Chrome'], ...chromeChannel };
const phone = { ...devices['Pixel 5'], ...chromeChannel };

/**
 * `pnpm test:e2e:browsers` also runs every spec on Edge, Firefox and WebKit, the engine
 * of Safari. Edge needs to be installed, or `PW_EDGE_PATH`; WebKit needs its system
 * libraries, or `PW_WEBKIT_WS` with Playwright's Docker image (see the README).
 */
const edgePath = process.env.PW_EDGE_PATH;
const webkitServer = process.env.PW_WEBKIT_WS;
const edge = edgePath
  ? { ...devices['Desktop Edge'], channel: undefined, launchOptions: { executablePath: edgePath } }
  : devices['Desktop Edge'];
const inWebkit = webkitServer ? { connectOptions: { wsEndpoint: webkitServer } } : {};
const OTHER_BROWSERS = process.env.E2E_ALL_BROWSERS
  ? [
      { name: 'Edge', use: edge },
      { name: 'Firefox', use: devices['Desktop Firefox'] },
      { name: 'Safari', use: { ...devices['Desktop Safari'], ...inWebkit } },
      { name: 'iPhone', use: { ...devices['iPhone 15'], ...inWebkit } },
    ]
  : [];

const OUTAGES = /outages\.spec\.ts/;
const apiUrl = `http://127.0.0.1:${BACKEND_PORT}`;
const HTTPS_PORT = Number(FRONTEND_PORT) + 343;
const siteUrl = `https://localhost:${HTTPS_PORT}`;

// A key of this run only. In the environment, so that the tests' own processes get it too.
process.env.E2E_COOKIE_KEY ??= randomBytes(32).toString('base64url');
process.env.SESSION_COOKIE_KEYS_JSON = JSON.stringify({ e2e: process.env.E2E_COOKIE_KEY });
process.env.SESSION_COOKIE_ACTIVE_KID = 'e2e';
process.env.E2E_RECEIPT_KEY ??= randomBytes(32).toString('base64url');
process.env.E2E_CERTIFICATE_DIR ??= makeCertificate();
process.env.E2E_REPLAY_PASSWORD ??= randomBytes(24).toString('hex');

export default defineConfig({
  testDir: './e2e-real',
  fullyParallel: true,
  timeout: 60000,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-real' }]],
  globalTeardown: './e2e-real/support/global-teardown.ts',
  use: {
    baseURL: siteUrl,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', testIgnore: OUTAGES, use: desktop },
    { name: 'Mobile Chrome', testIgnore: OUTAGES, use: phone },
    ...OTHER_BROWSERS.map((project) => ({ ...project, testIgnore: OUTAGES })),
    // They stop services that every other spec needs, so they run alone, at the end.
    {
      name: 'outages',
      testMatch: OUTAGES,
      use: desktop,
      dependencies: ['chromium', 'Mobile Chrome', ...OTHER_BROWSERS.map(({ name }) => name)],
    },
    { name: 'outages mobile', testMatch: OUTAGES, use: phone, dependencies: ['outages'] },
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
      url: `http://localhost:${FRONTEND_PORT}`,
      reuseExistingServer: false,
      timeout: 120 * 1000,
      env: {
        // Through the proxy that a spec can cut (`faults.mjs`).
        // Another address when the site goes through the certificate channel (API ADR-0052).
        API_URL: process.env.E2E_API_URL ?? `http://127.0.0.1:${API_PROXY_PORT}`,
        // Same secret on both sides (ADR-0032), read from the backend `.env`.
        BFF_SHARED_SECRET: backendEnvFile().BFF_SHARED_SECRET ?? '',
        // The storage's certificate, for the images this server optimizes.
        NODE_EXTRA_CA_CERTS: certificateFile(),
        MEDIA_ORIGINS: `https://localhost:${STORAGE_HTTPS_PORT}`,
        SESSION_COOKIE_KEYS_JSON: process.env.SESSION_COOKIE_KEYS_JSON,
        SESSION_COOKIE_ACTIVE_KID: process.env.SESSION_COOKIE_ACTIVE_KID,
        SESSION_ACTION_KEYS_JSON: JSON.stringify({ e2e: process.env.E2E_RECEIPT_KEY }),
        SESSION_ACTION_ACTIVE_KID: 'e2e',
        REPLAY_STORE_URL: replayStoreUrl(process.env.E2E_REPLAY_PASSWORD),
        SITE_ORIGIN: siteUrl,
      },
    },
    {
      command: `node e2e-real/support/https-site.mjs ${HTTPS_PORT} ${FRONTEND_PORT}`,
      url: siteUrl,
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
    },
  ],
});
