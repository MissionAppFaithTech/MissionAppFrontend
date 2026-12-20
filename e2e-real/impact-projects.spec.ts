import { expect, test, type Browser, type Page } from '@playwright/test';
import {
  approveMissionary,
  createMissionary,
  createSupporter,
  login,
  type TestAccount,
} from './support/accounts';

/**
 * Impact project (RF 9) against the real backend, storage and queue workers:
 * the owner creates it with a real cover upload, edits and deletes it (with
 * confirmation), and the public profile shows it for real to an anonymous
 * visitor (actions behind login) and to a logged-in supporter. Each test uses
 * its own approved missionary, so projects never collide.
 */

// 1×1 PNG: a real image for the storage and the media worker.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const visible = { visible: true } as const;

async function createProjectAsOwner(page: Page, title: string) {
  await page.goto('/profile/impact-projects');
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: /criar projeto de impacto/i })).toBeVisible();

  await page.getByLabel(/título do projeto/i).fill(title);
  await page.getByLabel(/descrição detalhada/i).fill('Construção de uma escola para as crianças.');
  await page.getByLabel(/link do vídeo/i).fill('https://youtu.be/dQw4w9WgXcQ');
  await page
    .getByLabel(/upload de foto de capa/i)
    .setInputFiles({ name: 'capa.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: /^criar projeto$/i }).click();

  await expect(page.getByRole('heading', { name: title }).filter(visible)).toBeVisible({
    timeout: 30000,
  });
}

async function openProjectTab(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await page.getByRole('tab', { name: /projetos/i }).click();
}

async function asAnonymous(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test.describe('Projeto de impacto (backend real)', () => {
  let owner: TestAccount;

  test.beforeEach(async ({ request }) => {
    owner = await createMissionary(request);
    approveMissionary(owner.username);
  });

  test('the owner creates it with a real cover, edits it and the profile shows the changes', async ({
    page,
  }) => {
    await login(page, owner.email, owner.password);
    await createProjectAsOwner(page, 'Escola Esperança');

    // The media worker compresses the cover in the background: until it is ready
    // the card shows a placeholder, so reload until the processed image is served.
    const cover = page.getByRole('img', { name: 'Escola Esperança' }).filter(visible).first();
    await expect(async () => {
      await page.reload();
      await expect(cover).toHaveAttribute('src', /^https?:/, { timeout: 2000 });
    }).toPass({ timeout: 45000 });
    await expect(page.locator('iframe[title*="Vídeo de apresentação"]')).toHaveCount(1);

    await page.getByRole('link', { name: 'Editar projeto de impacto' }).click();
    await expect(page.getByRole('heading', { name: /editar projeto de impacto/i })).toBeVisible();
    await page.getByLabel(/título do projeto/i).fill('Escola Esperança II');
    await page.getByRole('button', { name: /^salvar$/i }).click();

    await expect(page).toHaveURL(/\/profile\/impact-projects$/);
    await expect(
      page.getByRole('heading', { name: 'Escola Esperança II' }).filter(visible)
    ).toBeVisible();
  });

  test('an anonymous visitor sees the real project and gives freely, but must log in to report', async ({
    page,
    browser,
  }) => {
    await login(page, owner.email, owner.password);
    await createProjectAsOwner(page, 'Poço na Comunidade');

    const visitor = await asAnonymous(browser);
    await openProjectTab(visitor.page, `/user/${owner.username}`);
    await expect(
      visitor.page.getByRole('heading', { name: 'Poço na Comunidade' }).filter(visible)
    ).toBeVisible();
    await expect(visitor.page.getByText(/Dados de exemplo/).filter(visible)).toHaveCount(0);

    // Giving needs no account: the donation details open for a visitor too.
    await visitor.page
      .getByRole('button', { name: /^Ofertar$/ })
      .filter(visible)
      .last()
      .click();
    await expect(visitor.page.getByRole('heading', { name: /ofertar na missão/i })).toBeVisible();
    await expect(visitor.page.getByRole('dialog', { name: 'Entre para continuar' })).toHaveCount(0);
    await visitor.page.keyboard.press('Escape');

    // Reporting does: the visitor is asked to log in, coming back to the profile.
    await visitor.page.getByRole('button', { name: 'Mais opções do projeto' }).click();
    await visitor.page.getByRole('menuitem', { name: 'Denunciar' }).click();
    const dialog = visitor.page.getByRole('dialog', { name: 'Entre para continuar' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      `/login?next=%2Fuser%2F${owner.username}`
    );
    await visitor.context.close();
  });

  test('a logged-in supporter sees the real project and gives without being asked to log in', async ({
    page,
    browser,
    request,
  }) => {
    await login(page, owner.email, owner.password);
    await createProjectAsOwner(page, 'Biblioteca Comunitária');

    const supporter = await createSupporter(request);
    const context = await browser.newContext();
    const supporterPage = await context.newPage();
    await login(supporterPage, supporter.email, supporter.password);
    await openProjectTab(supporterPage, `/user/${owner.username}`);

    await expect(
      supporterPage.getByRole('heading', { name: 'Biblioteca Comunitária' }).filter(visible)
    ).toBeVisible();
    await supporterPage
      .getByRole('button', { name: /^Ofertar$/ })
      .filter(visible)
      .last()
      .click();
    await expect(supporterPage.getByRole('dialog', { name: 'Entre para continuar' })).toHaveCount(
      0
    );
    await expect(supporterPage.getByRole('dialog')).toBeVisible();
    await context.close();
  });

  test('the owner deletes it after confirming, and visitors stop seeing it at once', async ({
    page,
    browser,
  }) => {
    await login(page, owner.email, owner.password);
    await createProjectAsOwner(page, 'Projeto a Excluir');

    // A visitor reads (and caches) the public profile before the deletion.
    const visitor = await asAnonymous(browser);
    await openProjectTab(visitor.page, `/user/${owner.username}`);
    await expect(
      visitor.page.getByRole('heading', { name: 'Projeto a Excluir' }).filter(visible)
    ).toBeVisible();

    await page.getByRole('link', { name: 'Editar projeto de impacto' }).click();
    await page.getByRole('button', { name: 'Excluir projeto' }).click();
    const confirm = page.getByRole('dialog', { name: 'Excluir projeto de impacto?' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: /^Excluir$/ }).click();

    await expect(page).toHaveURL(/\/profile\/impact-projects$/);
    await expect(page.getByRole('heading', { name: /criar projeto de impacto/i })).toBeVisible();

    // The owner's delete expired the public cache: no stale project for visitors.
    await openProjectTab(visitor.page, `/user/${owner.username}`);
    await expect(
      visitor.page.getByRole('heading', { name: 'Nenhum projeto de impacto ainda' }).filter(visible)
    ).toBeVisible();
    await visitor.context.close();
  });
});
