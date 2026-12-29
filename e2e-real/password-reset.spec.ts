import { createHash, randomBytes, randomInt } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { createSupporter, login, loginRefused } from './support/accounts';
import { E2E_DATABASE, psql, psqlQuery } from './support/stack.mjs';

/** Forgot and reset password against the real API and database (backend ADR-0047). */

const visible = <T extends { filter: (o: { visible: boolean }) => T }>(locator: T) =>
  locator.filter({ visible: true });
const ANSWER = /se o email informado estiver cadastrado/i;
const NEW_PASSWORD = 'NovaSenha@E2e2';

async function askForLink(page: Page, email: string) {
  await page.waitForLoadState('networkidle');
  await visible(page.getByRole('textbox', { name: 'E-mail' })).fill(email);
  await visible(page.getByRole('button', { name: /enviar link/i })).click();
}

const storedToken = (username: string) =>
  psqlQuery(
    `SELECT COALESCE(recovery_password_token, '') FROM users WHERE username = '${username}'`,
    E2E_DATABASE
  );

/** The API keeps only the hash of the token it e-mails, so the test puts a known one in its place. */
function knownToken(username: string) {
  const token = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  psql(
    `UPDATE users SET recovery_password_token = '${hash}' WHERE username = '${username}'`,
    E2E_DATABASE
  );
  return token;
}

async function saveNewPassword(page: Page, token: string) {
  await page.goto(`/reset-password?token=${token}`);
  await page.waitForLoadState('networkidle');
  await visible(page.getByLabel(/^nova senha/i)).fill(NEW_PASSWORD);
  await visible(page.getByLabel(/^confirmar nova senha/i)).fill(NEW_PASSWORD);
  await visible(page.getByRole('button', { name: 'Salvar nova senha' })).click();
}

test('a person resets the password once, and only the new one signs in', async ({
  page,
  request,
}) => {
  const account = await createSupporter(request);
  await page.goto('/forgot-password');
  await askForLink(page, account.email);
  await expect(page.getByText(ANSWER)).toBeVisible();
  expect(storedToken(account.username)).not.toBe('');

  const token = knownToken(account.username);
  await saveNewPassword(page, token);
  await expect(page.getByRole('heading', { name: 'Senha alterada com sucesso!' })).toBeFocused();

  await loginRefused(page, account.email, account.password);
  await login(page, account.email, NEW_PASSWORD);

  // The same link does not work twice.
  await page.context().clearCookies();
  await saveNewPassword(page, token);
  await expect(page.getByRole('heading', { name: 'Link inválido ou expirado' })).toBeFocused();
  await expect(visible(page.getByRole('link', { name: 'Solicitar novo link' }))).toHaveAttribute(
    'href',
    '/forgot-password'
  );
});

test('an unknown e-mail gets the same answer, and the 4th request shows the wait', async ({
  page,
}) => {
  const email = `ninguem_${Date.now().toString(36)}${randomInt(1e6)}@missionapp.test`;
  await page.goto('/forgot-password');

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await askForLink(page, email);
    await expect(page.getByText(ANSWER)).toBeVisible();
    await visible(page.getByRole('button', { name: 'Enviar para outro e-mail' })).click();
  }
  await askForLink(page, email);

  await expect(
    page.getByRole('alert').filter({ hasText: /aguarde|tente novamente/i })
  ).toBeVisible();
  await expect(visible(page.getByRole('button', { name: /^Aguarde \d+ min$/ }))).toBeDisabled();
  await expect(visible(page.getByRole('textbox', { name: 'E-mail' }))).toHaveValue(email);
});
