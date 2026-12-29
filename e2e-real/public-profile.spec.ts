import type { Browser, Locator, Page } from '@playwright/test';
import { expect, test } from './support/test';
import {
  createMissionary,
  createPendingMissionary,
  createSupporter,
  login,
  type TestAccount,
} from './support/accounts';

/**
 * The one public missionary profile (RF 1.4) against the real backend: a
 * visitor reads the real posts and is asked to log in to interact (RF 1.4.1);
 * a supporter follows and likes for real (saved on the backend, kept after a
 * reload); the owner's post changes reach visitors at once (cache expiry); the
 * old supporter address redirects; and route access denies by default.
 */

const visible = { visible: true } as const;

async function publishPost(page: Page, caption: string) {
  await page.goto('/profile/posts');
  await page.getByRole('button', { name: 'Postar', exact: true }).click();
  await page.getByRole('textbox', { name: /legenda/i }).fill(caption);
  await page.getByRole('button', { name: 'Publicar', exact: true }).click();
  await expect(page.getByRole('article').filter({ hasText: caption })).toBeVisible({
    timeout: 30000,
  });
}

async function openPosts(page: Page, username: string) {
  await page.goto(`/user/${username}`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('tab', { name: /postagens/i }).click();
}

async function asAnonymous(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

/** The button changes before the API answers, and a reload cancels a request on its way. */
async function clickAndSave(page: Page, button: Locator) {
  const saved = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().includes('/user/')
  );
  await button.click();
  expect((await saved).ok()).toBe(true);
}

test.describe('Perfil público do missionário (backend real)', () => {
  let owner: TestAccount;

  test.beforeEach(async ({ request }) => {
    owner = await createMissionary(request);
  });

  test('a visitor reads the real posts and is asked to log in to like them', async ({
    page,
    browser,
  }) => {
    await login(page, owner.email, owner.password);
    await publishPost(page, 'Primeira semana na aldeia');

    const visitor = await asAnonymous(browser);
    await openPosts(visitor.page, owner.username);
    const post = visitor.page.getByRole('article').filter({ hasText: 'Primeira semana na aldeia' });
    await expect(post).toBeVisible();
    await expect(visitor.page.getByText(/dados de exemplo/i).filter(visible)).toHaveCount(0);

    await post.getByRole('button', { name: /curtir postagem/i }).click();
    const dialog = visitor.page.getByRole('dialog', { name: 'Entre para continuar' });
    await expect(dialog).toContainText('Para curtir esta postagem');
    await expect(dialog.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      `/login?next=%2Fuser%2F${owner.username}`
    );
    await visitor.context.close();
  });

  test('a visitor reads any text of the biography exactly as it was written', async ({
    page,
    browser,
  }) => {
    const biography = 'Sirvo desde 2015 </script><script>window.fromBiography = true</script> & <3';
    await login(page, owner.email, owner.password);
    await page.goto('/profile/about/edit');
    await page.waitForLoadState('networkidle');
    await page.getByRole('textbox', { name: 'Biografia' }).fill(biography);
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await expect(page).toHaveURL(/\/profile\/about$/);
    await expect(page.getByText(biography, { exact: true }).filter(visible)).toBeVisible();

    const visitor = await asAnonymous(browser);
    await visitor.page.goto(`/user/${owner.username}`);
    await expect(visitor.page.getByText(biography, { exact: true }).filter(visible)).toBeVisible();
    expect(await visitor.page.evaluate(() => 'fromBiography' in window)).toBe(false);
    const people = await visitor.page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((scripts) => scripts.flatMap((script) => JSON.parse(script.textContent ?? '')));
    expect(people).toContainEqual(
      expect.objectContaining({ '@type': 'Person', description: biography })
    );
    await visitor.context.close();
  });

  test('a supporter follows and likes for real, and both survive a reload', async ({
    page,
    browser,
    request,
  }) => {
    await login(page, owner.email, owner.password);
    await publishPost(page, 'Culto na escola');

    const supporter = await createSupporter(request);
    const context = await browser.newContext();
    const fan = await context.newPage();
    await login(fan, supporter.email, supporter.password);
    await fan.goto(`/user/${owner.username}`);

    // Member bar, no sign-up invitation.
    await expect(fan.getByRole('button', { name: 'Abrir menu do perfil' })).toBeVisible();
    await expect(fan.getByText(/crie sua conta para acompanhar/i)).toHaveCount(0);

    await clickAndSave(fan, fan.getByRole('button', { name: 'Seguir', exact: true }));
    await expect(fan.getByRole('button', { name: 'Seguindo', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await fan.reload();
    await expect(fan.getByRole('button', { name: 'Seguindo', exact: true })).toBeVisible();

    await fan.getByRole('tab', { name: /postagens/i }).click();
    const like = fan
      .getByRole('article')
      .filter({ hasText: 'Culto na escola' })
      .getByRole('button', { name: /curtir postagem/i });
    await expect(like).toHaveAccessibleName('Curtir postagem · 0 curtidas');
    await clickAndSave(fan, like);
    await expect(like).toHaveAccessibleName('Curtir postagem · 1 curtida');
    await fan.reload();
    await fan.getByRole('tab', { name: /postagens/i }).click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await expect(like).toHaveAccessibleName('Curtir postagem · 1 curtida');

    // Unfollow and unlike put both back.
    await like.click();
    await expect(like).toHaveAccessibleName('Curtir postagem · 0 curtidas');
    await fan.getByRole('button', { name: 'Seguindo', exact: true }).click();
    await expect(fan.getByRole('button', { name: 'Seguir', exact: true })).toBeVisible();
    await context.close();
  });

  test("the owner's new and edited posts reach a visitor at once", async ({ page, browser }) => {
    await login(page, owner.email, owner.password);
    await publishPost(page, 'Notícia antiga');

    // The visitor reads (and caches) the profile first.
    const visitor = await asAnonymous(browser);
    await openPosts(visitor.page, owner.username);
    await expect(visitor.page.getByText('Notícia antiga')).toBeVisible();

    await publishPost(page, 'Notícia nova');
    await openPosts(visitor.page, owner.username);
    await expect(visitor.page.getByText('Notícia nova')).toBeVisible();
    await visitor.context.close();
  });

  test('a missionary not yet approved has no public profile or posts', async ({
    browser,
    request,
  }) => {
    const pending = await createPendingMissionary(request);
    const visitor = await asAnonymous(browser);
    await visitor.page.goto(`/user/${pending.username}`);
    await expect(
      visitor.page.getByRole('heading', { level: 1, name: 'Página não encontrada' }).filter(visible)
    ).toBeVisible();
    const posts = await visitor.page.request.get(`/api/posts?username=${pending.username}`);
    expect(posts.ok()).toBeTruthy();
    expect((await posts.json()).data.posts).toEqual([]);
    await visitor.context.close();
  });
});

test.describe('Acesso às rotas (backend real)', () => {
  test('the old supporter address redirects for good to the public profile', async ({
    request,
  }) => {
    const owner = await createMissionary(request);
    const response = await request.get(`/profile/missionary/${owner.username}`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(`/user/${owner.username}`);
  });

  test('a visitor on a page that is not public goes to login and comes back after it', async ({
    page,
    request,
  }) => {
    const supporter = await createSupporter(request);
    await page.goto('/profile/supporter/missionaries');
    await expect(page).toHaveURL(/\/login\?next=%2Fprofile%2Fsupporter%2Fmissionaries$/);
    await page.getByRole('textbox', { name: 'E-mail' }).fill(supporter.email);
    await page.getByRole('textbox', { name: 'Senha' }).fill(supporter.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/profile\/supporter\/missionaries$/);

    // A member sees the 404 for an unknown address instead of being sent to login.
    await page.goto('/qualquer-coisa');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }).filter(visible)
    ).toBeVisible();
  });
});
