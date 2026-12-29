import type { Page, Request } from '@playwright/test';
import { sessionCookies } from './support/browserSession';
import {
  donationMessageOf,
  openSessions,
  signedInMissionary,
  visible,
} from './support/sessionSteps';
import { expect, test } from './support/test';

/** Changes that only the browser of the session can make (ADR-0012), against the real API. */
const DONATION = '/api/missionaries/donation-settings';
const CHANGES = [DONATION, '/api/account/email', '/api/account/password', '/api/account/closure'];

const message = (page: Page) => page.getByLabel(/mensagem de gratidão e direcionamento/i);
const save = (page: Page) => page.getByRole('button', { name: /salvar configurações/i }).click();
const saved = (page: Page) =>
  visible(page.getByText('Configurações financeiras salvas com sucesso!')).first();

test('with copied cookies nothing can be changed, and the owner stays signed in', async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  const account = await signedInMissionary(page);
  const thief = await browser.newContext();
  await thief.addCookies(await sessionCookies(context));
  const stolen = await thief.newPage();
  await stolen.goto('/profile/financial-settings');

  // Straight to the routes, as a page of this site, without a signature.
  const answers = await stolen.evaluate(async (paths) => {
    const context = (await (await fetch('/api/auth/local-state')).json()).contextId as string;
    const statuses = [];
    for (const path of paths) {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-ma-context': context },
        body: JSON.stringify({ encryptedEnvelope: 'x'.repeat(40) }),
      });
      statuses.push(response.status);
    }
    return statuses;
  }, CHANGES);
  expect(answers).toEqual([403, 403, 403, 403]);

  // And through the form: this browser has no key, so it has to sign in.
  await message(stolen).fill('Pix trocado');
  await save(stolen);
  await expect(stolen).toHaveURL(/\/login\?reason=expired/);
  await expect(stolen.getByRole('textbox', { name: 'E-mail' })).toBeVisible();
  await thief.close();
  expect(donationMessageOf(account)).not.toBe('Pix trocado');
  expect(openSessions(account)).toBe(1);

  await page.goto('/profile/financial-settings');
  await message(page).fill('Salvo pelo dono');
  await save(page);
  await expect(saved(page)).toBeVisible();
  expect(donationMessageOf(account)).toBe('Salvo pelo dono');
});

test('a captured request is worth nothing a second time', async ({ page, context }) => {
  const account = await signedInMissionary(page);
  await page.goto('/profile/financial-settings');
  await message(page).fill('Primeira versão');
  const captured = page.waitForRequest((sent: Request) => sent.url().endsWith(DONATION));
  await save(page);
  const request = await captured;
  await expect(saved(page)).toBeVisible();

  const body = request.postData()!;
  expect(Object.keys(JSON.parse(body))).toEqual(['donationMessage', 'encryptedEnvelope']);
  const headers = Object.fromEntries(
    Object.entries(await request.allHeaders()).filter(([name]) => !/^(:|content-length)/.test(name))
  );
  const again = await context.request.post(DONATION, { headers, data: body });

  expect(again.status()).toBe(409);
  expect((await again.json()).code).toBe('E_REQUEST_REPLAY');
  expect(donationMessageOf(account)).toBe('Primeira versão');
});
