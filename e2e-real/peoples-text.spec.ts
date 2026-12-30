import type { Page } from '@playwright/test';
import {
  createAdmin,
  createMissionary,
  createPendingMissionary,
  createSupporter,
  login,
} from './support/accounts';
import { visible } from './support/sessionSteps';
import { E2E_DATABASE, psql } from './support/stack.mjs';
import { expect, test } from './support/test';

/**
 * Script text already stored in the real database, whatever let it in: every page shows it
 * as text and runs nothing (ADR-0011). Biographies and posts are tested where they are
 * written; campaigns still show sample data only.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const attack = (place: string) =>
  `${place} </script><script>window.ran="${place}"</script><img src=x onerror="window.ran=1">`;
const NAME = attack('nome');
const TITLE = attack('titulo');
const DESCRIPTION = attack('descricao');

async function expectOnlyText(page: Page, path: string, ...texts: string[]) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  for (const text of texts) await expect(visible(page.getByText(text)).first()).toBeVisible();
  expect(await page.evaluate(() => 'ran' in window), path).toBe(false);
  await expect(page.locator('img[src="x"]'), path).toHaveCount(0);
}

test('a name and a project with script text are only text, in public and private pages', async ({
  page,
  browser,
}) => {
  test.slow();
  const owner = await createMissionary(page.request);
  await login(page, owner.email, owner.password);
  await page.goto('/profile/impact-projects');
  await page.waitForLoadState('networkidle');
  await page.getByLabel(/título do projeto/i).fill(TITLE);
  await page.getByLabel(/descrição detalhada/i).fill(DESCRIPTION);
  await page
    .getByLabel(/upload de foto de capa/i)
    .setInputFiles({ name: 'capa.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: /^criar projeto$/i }).click();
  await expect(visible(page.getByRole('heading', { name: TITLE }))).toBeVisible({
    timeout: 30_000,
  });
  // The form refuses such a name: here it is already in the database.
  psql(`UPDATE users SET full_name = '${NAME}' WHERE username = '${owner.username}'`, E2E_DATABASE);

  await expectOnlyText(page, '/profile/impact-projects', NAME, TITLE, DESCRIPTION);
  await expectOnlyText(page, '/profile/about', NAME);
  await expectOnlyText(page, '/profile/settings');

  const visitor = await browser.newContext();
  const supporter = await createSupporter(page.request);
  const pages = [await visitor.newPage()];
  const member = await browser.newContext();
  pages.push(await member.newPage());
  await login(pages[1], supporter.email, supporter.password);
  for (const viewer of pages) {
    await expectOnlyText(viewer, `/user/${owner.username}`, NAME);
    await viewer.getByRole('tab', { name: /projetos/i }).click();
    await expect(visible(viewer.getByText(TITLE)).first()).toBeVisible();
    await expect(visible(viewer.getByText(DESCRIPTION)).first()).toBeVisible();
    expect(await viewer.evaluate(() => 'ran' in window)).toBe(false);
  }
  await visitor.close();
  await member.close();
});

test('an administrator reads the script in a new registration as text', async ({ page }) => {
  const pending = await createPendingMissionary(page.request);
  psql(
    `UPDATE users SET full_name = '${NAME}' WHERE username = '${pending.username}'`,
    E2E_DATABASE
  );
  const admin = await createAdmin(page.request);
  await login(page, admin.email, admin.password);

  await expectOnlyText(page, '/admin', NAME);
});
