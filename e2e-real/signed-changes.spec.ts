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
const ID = '019a0000-0000-7000-8000-000000000001';
const CHANGES = [
  ['POST', DONATION],
  ['POST', '/api/account/email'],
  ['POST', '/api/account/password'],
  ['POST', '/api/account/closure'],
  // Everything the public can see.
  ['PATCH', '/api/account/profile'],
  ['PATCH', '/api/missionaries/profile'],
  ['PATCH', '/api/missionaries/about'],
  ['POST', '/api/posts'],
  ['PATCH', `/api/posts/${ID}`],
  ['DELETE', `/api/posts/${ID}`],
  ['POST', '/api/impact-projects'],
  ['PATCH', `/api/impact-projects/${ID}`],
  ['DELETE', `/api/impact-projects/${ID}`],
  ['POST', '/api/media-assets/uploads'],
  ['POST', `/api/media-assets/${ID}/completion`],
  ['POST', '/api/missionary-agencies'],
  ['POST', '/api/faith-communities'],
  ['PATCH', `/api/faith-communities/${ID}`],
];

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
  const answers = await stolen.evaluate(async (changes) => {
    const context = (await (await fetch('/api/auth/local-state')).json()).contextId as string;
    const statuses = [];
    for (const [method, path] of changes) {
      const response = await fetch(path, {
        method,
        headers: { 'content-type': 'application/json', 'x-ma-context': context },
        body: JSON.stringify({ encryptedEnvelope: 'x'.repeat(40), content: 'Invadido' }),
      });
      statuses.push(`${response.status} ${method} ${path}`);
    }
    return statuses;
  }, CHANGES);
  expect(answers).toEqual(CHANGES.map(([method, path]) => `403 ${method} ${path}`));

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

test('a text saved in "Sobre" is there when the page comes back, without reloading', async ({
  page,
}) => {
  await signedInMissionary(page);
  await page.goto('/profile/about');
  await page.goto('/profile/about/edit');
  const text = `Sirvo no sertão ${Date.now()}`;
  await page.getByRole('textbox', { name: 'Biografia' }).fill(text);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page).toHaveURL(/\/profile\/about$/);
  await expect(visible(page.getByText(text)).first()).toBeVisible();
});
