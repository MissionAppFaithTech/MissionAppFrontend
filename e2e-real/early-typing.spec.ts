import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { createMissionary, login } from './support/accounts';

/** Forms used before our scripts arrive, against the real backend and on every browser. */
async function openSlowly(page: Page, path: string) {
  const { promise: arrived, resolve: release } = Promise.withResolvers<void>();
  await page.route(/_next\/static\/.*\.js/, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto(path, { waitUntil: 'commit' });
  return release;
}

const formReady = (page: Page) => page.locator('form[data-ready]').first().waitFor();

test('someone who signs in before the page loads enters with one press', async ({
  page,
  request,
}) => {
  const owner = await createMissionary(request);
  const addresses: string[] = [];
  page.on('request', (sent) => addresses.push(sent.url()));

  const finishLoading = await openSlowly(page, '/login');
  await page.getByRole('textbox', { name: 'E-mail' }).fill(owner.email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(owner.password);
  await page.getByRole('textbox', { name: 'Senha' }).press('Enter');
  finishLoading();
  await expect(page).toHaveURL(/\/profile/);
  const secret = encodeURIComponent(owner.password);
  expect(addresses.filter((url) => url.includes(secret) || url.includes('password='))).toEqual([]);
});

test('a biography typed before the page loads is saved', async ({ page, request }) => {
  const owner = await createMissionary(request);
  await login(page, owner.email, owner.password);

  const finishLoading = await openSlowly(page, '/profile/about/edit');
  await page.getByRole('textbox', { name: 'Biografia' }).fill('Texto escrito cedo');
  finishLoading();
  await formReady(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  await expect(page).toHaveURL(/\/profile\/about$/);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.reload();
  await expect(page.getByText('Texto escrito cedo').filter({ visible: true })).toBeVisible();
});
