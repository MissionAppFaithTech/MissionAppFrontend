import { expect, test, type Page } from '@playwright/test';
import { mockSession } from './support/session';

/** Opens a page and holds our scripts back, as a slow connection does. */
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

test.describe('Forms used before the page finishes loading', () => {
  test('the password never goes to the address, and one press is enough to sign in', async ({
    page,
  }) => {
    const finishLoading = await openSlowly(page, '/login');
    await page.getByRole('textbox', { name: 'E-mail' }).fill('samuel@privado.test');
    await page.getByRole('textbox', { name: 'Senha' }).fill('Senha@123');
    await page.getByRole('textbox', { name: 'Senha' }).press('Enter');
    await page.waitForTimeout(300);
    expect(page.url()).toMatch(/\/login$/);
    finishLoading();
    await expect(page).toHaveURL(/\/profile/);
    expect(page.url()).not.toContain('Senha');
  });

  test('a biography typed early is saved', async ({ page }) => {
    await mockSession(page, 'MISSIONARY');
    // The simulated API keeps what is saved: the same text again would be no change.
    const text = `Texto escrito cedo ${crypto.randomUUID()}`;
    const finishLoading = await openSlowly(page, '/profile/about/edit');
    await page.getByRole('textbox', { name: 'Biografia' }).fill(text);
    finishLoading();
    await formReady(page);
    await expect(page.getByRole('textbox', { name: 'Biografia' })).toHaveValue(text);
    const saved = page.waitForRequest('**/api/missionaries/about');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    expect((await saved).postData()).toContain(text);
    await expect(page).toHaveURL(/\/profile\/about$/);
    await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
  });

  test('a sign-up keeps what was typed early', async ({ page }) => {
    const finishLoading = await openSlowly(page, '/register/supporters');
    const name = page.getByRole('textbox', { name: /nome/i }).first();
    await name.fill('Maria da Silva');
    finishLoading();
    await formReady(page);
    await expect(name).toHaveValue('Maria da Silva');
    expect(page.url()).toMatch(/\/register\/supporters$/);
  });
});
