import { defineConfig, devices } from '@playwright/test';

/**
 * A few journeys through the whole installation, as it would run on a server: the Docker images
 * behind nginx, with certificates (backend ADR-0054). Start it first, with `just stack-up` in the
 * backend's repository, then `pnpm test:e2e:stack`. Every rule of the site itself is tested by
 * `test:e2e:browsers`; here, only that the pieces work together.
 */
export default defineConfig({
  testDir: './e2e-stack',
  timeout: 60_000,
  retries: 0,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    ...(process.env.PW_BUNDLED_CHROMIUM ? {} : { channel: 'chrome' }),
    // A wrong button should say so in seconds, not at the end of the minute.
    actionTimeout: 15_000,
    baseURL: process.env.STACK_URL ?? 'https://missionapp.localhost:8443',
    // Our own authority, which only this installation knows.
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
});
