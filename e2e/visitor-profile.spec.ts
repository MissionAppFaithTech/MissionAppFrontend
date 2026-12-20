import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';

test.describe('Visitor Profile E2E', () => {
  test('loads public missionary profile, verifies tabs and locked content notice', async ({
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

    // Guest CTA Banner
    await expect(
      page.getByText(/crie sua conta para acompanhar/i).filter({ visible: true })
    ).toBeVisible();

    // Tabs switching
    const sobreTab = page.getByRole('tab', { name: /sobre/i });
    await sobreTab.click();
    await expect(
      page.getByText('Comecei em 2015 no sertão nordestino.').filter({ visible: true })
    ).toBeVisible();
    await expect(page.getByText('Dados de exemplo')).toHaveCount(0);

    const postagensTab = page.getByRole('tab', { name: /postagens/i });
    await postagensTab.click();
    await expect(
      page.getByText(/veja todas as postagens e orações/i).filter({ visible: true })
    ).toBeVisible();

    // The impact project comes from the API (RF 9.3): no example badge on its tab.
    const projetosTab = page.getByRole('tab', { name: /projetos/i });
    await projetosTab.click();
    await expect(
      page
        .getByRole('heading', { name: 'Escola Esperança na Comunidade' })
        .filter({ visible: true })
    ).toBeVisible();
    await expect(page.getByText(/Dados de exemplo/).filter({ visible: true })).toHaveCount(0);

    const campanhaTab = page.getByRole('tab', { name: /campanha/i });
    await campanhaTab.click();
    await expect(page.getByRole('button', { name: /ofertar na campanha/i })).toBeVisible();
  });

  test('a username without a visible profile gets the 404 page', async ({ page }) => {
    await page.goto('/user/_SamiMendonca');

    await expect(
      page
        .getByRole('heading', { level: 1, name: 'Página não encontrada' })
        .filter({ visible: true })
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test('the supporter view shows the same real profile, accessibly', async ({ page }) => {
    await page.goto('/profile/missionary/samuel_missionary');

    await expect(
      page.getByRole('heading', { level: 1, name: /samuel mendonça/i }).filter({ visible: true })
    ).toBeVisible();
    await expect(
      page
        .getByRole('button', { name: /ofertar/i })
        .filter({ visible: true })
        .first()
    ).toBeVisible();

    await page.waitForFunction(
      () => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]')
    );
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test('an anonymous visitor reads the project, but "Ofertar" and "Denunciar" ask to log in', async ({
    page,
  }) => {
    await page.goto('/user/samuel_missionary');
    await page.getByRole('tab', { name: /projetos/i }).click();
    const card = page.getByText('Escola Esperança na Comunidade').filter({ visible: true });
    await expect(card).toBeVisible();
    await expect(
      page.getByText(/escola cristã para as crianças da comunidade/i).filter({ visible: true })
    ).toBeVisible();
    await expect(page.locator('iframe[title*="Vídeo de apresentação"]')).toHaveCount(1);

    await page
      .getByRole('button', { name: /^Ofertar$/ })
      .filter({ visible: true })
      .last()
      .click();
    const dialog = page.getByRole('dialog', { name: 'Entre para continuar' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('link', { name: 'Entrar' })).toBeFocused();
    await expect(dialog.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      '/login?next=%2Fuser%2Fsamuel_missionary'
    );
    await expect(dialog.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
      'href',
      '/select-role'
    );
    const axe = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Mais opções do projeto' }).click();
    await page.getByRole('menuitem', { name: 'Denunciar' }).click();
    await expect(page.getByRole('dialog', { name: 'Entre para continuar' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: /denunciar/i })).toHaveCount(0);
  });

  test('"Entrar" in the dialog logs in and comes back to the same profile', async ({ page }) => {
    await page.goto('/user/samuel_missionary');
    await page.getByRole('tab', { name: /projetos/i }).click();
    await page
      .getByRole('button', { name: /^Ofertar$/ })
      .filter({ visible: true })
      .last()
      .click();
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

    const axe = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
  });
});
