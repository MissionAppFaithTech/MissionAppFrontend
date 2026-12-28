import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { mockSession } from './support/session';

const PROFILE = '/user/samuel_missionary';

async function axe(page: Page) {
  await page.waitForFunction(
    () => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]')
  );
  const results = await new AxeBuilder({ page })
    .exclude('iframe')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe('Public missionary profile', () => {
  test('shows the real profile, project and posts, with only the campaign as example', async ({
    page,
  }) => {
    // The fake backend (e2e/support/mock-api.mjs) knows one approved missionary.
    await page.goto('/user/Samuel_Missionary');

    await expect(
      page.getByRole('heading', { level: 1, name: /samuel mendonça/i }).filter({ visible: true })
    ).toBeVisible();
    // NOTE: with Cache Components the <title> streams into <body>, so match the
    // visible handle exactly instead of any node containing the username.
    await expect(
      page.getByText('@samuel_missionary', { exact: true }).filter({ visible: true })
    ).toBeVisible();
    await expect(
      page.getByText(/crie sua conta para acompanhar/i).filter({ visible: true })
    ).toBeVisible();

    await expect(
      page.getByText('Comecei em 2015 no sertão nordestino.').filter({ visible: true })
    ).toBeVisible();

    await page.getByRole('tab', { name: /postagens/i }).click();
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(
      page.getByRole('button', { name: 'Curtir postagem · 3 curtidas' }).first()
    ).toBeVisible();
    await expect(page.getByText(/dados de exemplo/i).filter({ visible: true })).toHaveCount(0);

    await page.getByRole('tab', { name: /projetos/i }).click();
    await expect(
      page
        .getByRole('heading', { name: 'Escola Esperança na Comunidade' })
        .filter({ visible: true })
    ).toBeVisible();
    await expect(page.getByText(/dados de exemplo/i).filter({ visible: true })).toHaveCount(0);

    await page.getByRole('tab', { name: /campanha/i }).click();
    await expect(page.getByText(/dados de exemplo/i).filter({ visible: true })).toBeVisible();
    await axe(page);
  });

  test('a username without a visible profile gets the 404 page', async ({ page }) => {
    await page.goto('/user/_SamiMendonca');

    await expect(
      page
        .getByRole('heading', { level: 1, name: 'Página não encontrada' })
        .filter({ visible: true })
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
    await axe(page);
  });

  test('a supporter follows, likes and reports for real, with the member bar', async ({ page }) => {
    await mockSession(page, 'SUPPORTER', 'e2e-supporter-follows');
    await page.goto(PROFILE);

    // The member's bar, not the visitor's; no sign-up invitation.
    await expect(page.getByRole('button', { name: 'Abrir menu do perfil' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Cadastre-se' })).toHaveCount(0);
    await expect(page.getByText(/crie sua conta para acompanhar/i)).toHaveCount(0);

    const follow = page.getByRole('button', { name: 'Seguir', exact: true });
    await expect(follow).toHaveAttribute('aria-pressed', 'false');
    await follow.click();
    const following = page.getByRole('button', { name: 'Seguindo', exact: true });
    await expect(following).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Você agora segue Samuel Mendonça.')).toBeVisible();

    // Survives a reload: it was saved on the backend.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Seguindo', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Seguindo', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Seguir', exact: true })).toBeVisible();
    await expect(page.getByText('Você deixou de seguir Samuel Mendonça.')).toBeVisible();

    await page.getByRole('tab', { name: /postagens/i }).click();
    const like = page
      .getByRole('article')
      .first()
      .getByRole('button', { name: /curtir postagem/i });
    await expect(like).toHaveAccessibleName('Curtir postagem · 3 curtidas');
    await like.click();
    await expect(like).toHaveAccessibleName('Curtir postagem · 4 curtidas');
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await page.getByRole('tab', { name: /postagens/i }).click();
    const liked = page
      .getByRole('article')
      .first()
      .getByRole('button', { name: /curtir postagem/i });
    await expect(liked).toHaveAttribute('aria-pressed', 'true');
    await liked.click();
    await expect(liked).toHaveAccessibleName('Curtir postagem · 3 curtidas');

    await page.getByRole('button', { name: 'Mais opções da postagem' }).first().click();
    await page.getByRole('menuitem', { name: 'Denunciar' }).click();
    await expect(page.getByRole('dialog', { name: 'Denunciar' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Entre para continuar' })).toHaveCount(0);
    await axe(page);
  });

  test('the old supporter address redirects for good to the public profile', async ({
    page,
    request,
  }) => {
    const response = await request.get('/profile/missionary/samuel_missionary', {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(PROFILE);

    await mockSession(page, 'SUPPORTER');
    await page.goto('/profile/missionary/samuel_missionary');
    await expect(page).toHaveURL(new RegExp(`${PROFILE}$`));
  });

  test('"Entrar" in the dialog logs in and comes back to the same profile', async ({ page }) => {
    await page.goto(PROFILE);
    await page.getByRole('button', { name: 'Seguir', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Entre para continuar' })
      .getByRole('link', { name: 'Entrar' })
      .click();

    await expect(page).toHaveURL(/\/login\?next=%2Fuser%2Fsamuel_missionary/);
    await page.getByRole('textbox', { name: 'E-mail' }).fill('samuel@privado.test');
    await page.getByRole('textbox', { name: 'Senha' }).fill('Senha@123');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page).toHaveURL(/\/user\/samuel_missionary$/);
  });

  test('an anonymous visitor opens the public DonationModal directly from the header "Ofertar" (RF 1.4 / RF 12.2)', async ({
    page,
  }) => {
    await page.goto('/user/samuel_missionary');

    await page
      .getByRole('button', { name: /^Ofertar$/ })
      .filter({ visible: true })
      .first()
      .click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: /ofertar na missão/i })).toBeVisible();
    await expect(dialog.getByText('samuel@missao.org')).toBeVisible();

    await dialog.getByRole('tab', { name: /transferência bancária/i }).click();
    await expect(dialog.getByText('***.982.247-**')).toBeVisible();
    await expect(dialog.getByText('529.982.247-25')).toHaveCount(0);

    // Audit the settled dialog: mid fade-in, axe measures blended colors.
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running')
    );
    const axeResults = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });
});

test.describe('Route access (deny by default)', () => {
  test('a visitor on a page that is not public goes to login, keeping the address', async ({
    page,
  }) => {
    await page.goto('/qualquer-coisa?x=1');
    await expect(page).toHaveURL(/\/login\?next=%2Fqualquer-coisa%3Fx%3D1$/);
  });

  test('a member on an unknown address gets the 404 page, not login', async ({ page }) => {
    await mockSession(page, 'SUPPORTER');
    await page.goto('/qualquer-coisa');
    await expect(
      page
        .getByRole('heading', { level: 1, name: 'Página não encontrada' })
        .filter({ visible: true })
    ).toBeVisible();
  });

  test('public pages and their images stay open to a visitor', async ({ page, request }) => {
    for (const path of ['/', '/explore', PROFILE, '/campaign/campanha-educacao-esperanca']) {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(200);
    }
    expect((await request.get('/logos/logo_light.PNG', { maxRedirects: 0 })).status()).toBe(200);
    await page.goto('/');
    await expect(page.getByRole('main')).toBeVisible();
  });
});
