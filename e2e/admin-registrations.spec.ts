import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { stopMotion } from './support/motion';
import { mockSession } from './support/session';

const PASSWORD = 'Senha@123';
const NAME = 'Ana Carolina Silva';

/** An administrator of its own for each run, so no test finds what another one approved. */
function signIn(page: Page, name: string) {
  const { project, retry, repeatEachIndex } = test.info();
  const run = `${project.name}-${retry}-${repeatEachIndex}`.replaceAll(' ', '-');
  return mockSession(page, 'ADMIN', `e2e-admin-${name}-${run}`);
}

const openDialog = async (page: Page, name = NAME) => {
  await page.getByRole('button', { name: `Aprovar cadastro de ${name}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Aprovar cadastro' });
  await expect(dialog).toBeVisible();
  return dialog;
};

async function assertAccessible(page: Page) {
  await stopMotion(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
  const fits = () => document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  expect(await page.evaluate(fits)).toBe(true);
}

test('approves one missionary with the password, and the list stays right after a reload', async ({
  page,
}) => {
  await signIn(page, 'approve');
  await page.goto('/admin');
  const items = page.getByRole('main').getByRole('listitem');
  await expect(items).toHaveCount(20);

  const dialog = await openDialog(page);
  const password = dialog.getByLabel('Senha atual', { exact: false }).first();
  await expect(password).toBeFocused();
  await password.fill('not my password');
  await dialog.getByRole('button', { name: 'Aprovar cadastro' }).click();
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  await expect(password).toBeFocused();
  await expect(password).toHaveValue('');

  await password.fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Aprovar cadastro' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText(`Cadastro aprovado. Avisaremos ${NAME} por e-mail.`)).toBeVisible();
  await expect(page.getByRole('heading', { name: NAME })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cadastros pendentes' })).toBeFocused();

  await page.reload();
  await expect(items).toHaveCount(20);
  await expect(page.getByRole('heading', { name: NAME })).toHaveCount(0);
  await page.getByRole('button', { name: 'Carregar mais' }).click();
  await expect(items).toHaveCount(21);
});

test('gives the focus back when the person gives up, and sends nothing', async ({ page }) => {
  await signIn(page, 'cancel');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/approval'))
      sent.push(request.url());
  });
  await page.goto('/admin');
  const dialog = await openDialog(page);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button', { name: `Aprovar cadastro de ${NAME}` })).toBeFocused();
  expect(sent).toEqual([]);
});

test('never sends the password in the open', async ({ page }) => {
  await signIn(page, 'sealed');
  await page.goto('/admin');
  const dialog = await openDialog(page);
  await dialog.getByLabel('Senha atual', { exact: false }).first().fill(PASSWORD);
  const leaving = page.waitForRequest((sent) => sent.url().endsWith('/approval'));
  await dialog.getByRole('button', { name: 'Aprovar cadastro' }).click();
  const request = await leaving;
  expect(Object.keys(request.postDataJSON())).toEqual(['encryptedEnvelope']);
  expect(request.postData()).not.toContain(PASSWORD);
  expect(request.headers()).toHaveProperty('signature');
});

test('says so when nobody waits', async ({ page }) => {
  await signIn(page, 'empty');
  await page.goto('/admin');
  await expect(page.getByText('Nenhum cadastro aguarda aprovação')).toBeVisible();
  await assertAccessible(page);
});

for (const width of [360, 768, 1280, 1920]) {
  test(`the list and the confirmation are accessible at ${width}px`, async ({ page }) => {
    await signIn(page, `width-${width}`);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: NAME })).toBeVisible();
    await expect(page.getByRole('main')).toHaveCount(1);
    await assertAccessible(page);
    const dialog = await openDialog(page);
    await assertAccessible(page);
    for (let press = 0; press < 5; press++) await page.keyboard.press('Tab');
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  });
}

test('is accessible in the dark', async ({ page }) => {
  await signIn(page, 'dark');
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: NAME })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await assertAccessible(page);
  await openDialog(page);
  await assertAccessible(page);
  await page.screenshot({ path: test.info().outputPath('admin-dark.png') });
});
