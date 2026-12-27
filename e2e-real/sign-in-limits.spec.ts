import { randomInt } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createSupporter, login } from './support/accounts';

/**
 * Production limits seen from the browser, against the real API (backend
 * ADR-0047): the wait on the button, nothing resent on its own, and the
 * anonymous browser id.
 */
const visible = <T extends { filter: (o: { visible: boolean }) => T }>(locator: T) =>
  locator.filter({ visible: true });

async function tryToSignIn(page: Page, email: string) {
  await visible(page.getByRole('textbox', { name: 'E-mail' })).fill(email);
  await visible(page.getByRole('textbox', { name: 'Senha' })).fill('Senha@Errada1');
  const answered = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/login')
  );
  await visible(page.getByRole('button', { name: 'Entrar' })).click();
  await answered;
}

test('the 11th sign-in for one e-mail shows the wait and keeps what was typed, even without an account', async ({
  page,
}) => {
  const email = `ninguem_${Date.now().toString(36)}${randomInt(1e6)}@missionapp.test`;
  await page.goto('/login');
  await page.waitForLoadState('networkidle');

  for (let attempt = 0; attempt < 10; attempt += 1) {
    await tryToSignIn(page, email);
    // Refused as a wrong password, not limited: the button is ready again.
    await expect(visible(page.getByRole('button', { name: 'Entrar' }))).toBeEnabled();
  }
  let resent = 0;
  await tryToSignIn(page, email);
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/login')) resent += 1;
  });

  await expect(page.getByRole('alert').filter({ hasText: /muitas tentativas/i })).toBeVisible();
  await expect(visible(page.getByRole('button', { name: /^Aguarde \d+ (min|s)$/ }))).toBeDisabled();
  await expect(visible(page.getByRole('textbox', { name: 'E-mail' }))).toHaveValue(email);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(axe.violations).toEqual([]);
  expect(resent).toBe(0);
});

test('the browser gets one anonymous id, kept through sign-in and never readable by scripts', async ({
  page,
  request,
  context,
}) => {
  const account = await createSupporter(request);
  const prepared = page.waitForResponse((response) => response.url().endsWith('/api/auth/browser'));
  await page.goto('/login');
  expect((await prepared).status()).toBe(204);

  const idOf = async () =>
    (await context.cookies()).find((cookie) => cookie.name === '__Host-ma-device');
  const first = await idOf();
  expect(first).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('ma-device');

  await login(page, account.email, account.password);
  expect((await idOf())?.value).toBe(first?.value);
});
