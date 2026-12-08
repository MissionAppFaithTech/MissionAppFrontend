import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';

test('visitor reads public content and receives dismissible authentication prompts without writes', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({
    width: testInfo.project.name === 'chromium' ? 1280 : 360,
    height: 900,
  });
  const writes: string[] = [];
  page.on('request', (request) => {
    if (
      new URL(request.url()).origin === new URL(testInfo.project.use.baseURL!).origin &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
    )
      writes.push(`${request.method()} ${request.url()}`);
  });
  const scan = async () => {
    const dialogContainer = page.locator('.MuiDialog-container').filter({ visible: true });
    if (await dialogContainer.count())
      await expect(dialogContainer.first()).toHaveCSS('opacity', '1');
    await page.waitForFunction(
      () => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]')
    );
    const result = await new AxeBuilder({ page })
      // Third-party video players are audited separately; this scan covers our document.
      .exclude('iframe')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(result.violations).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    if (testInfo.project.name === 'Mobile Chrome') {
      await page.setViewportSize({ width: 320, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      ).toBe(true);
      if (await dialogContainer.count()) {
        for (const control of await page.getByRole('dialog').getByRole('link').all()) {
          const bounds = await control.boundingBox();
          expect(bounds?.width).toBeGreaterThanOrEqual(44);
          expect(bounds?.height).toBeGreaterThanOrEqual(44);
        }
      }
      await page.setViewportSize({ width: 360, height: 900 });
    }
  };
  for (const theme of ['light', 'dark']) {
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
    await page.goto('/');
    await expect(page.locator('main')).toBeVisible();
    await page.goto('/explore');
    await expect(page.getByRole('heading', { name: 'Navegação & Descoberta' })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Controle de visualização do usuário' })
    ).toHaveCount(0);
    await scan();
    await page.goto('/user/samuel_missionary');
    await expect(page.getByRole('heading', { level: 1, name: 'Samuel Mendonça' })).toBeVisible();
    if (testInfo.project.name !== 'chromium') {
      const search = page.getByRole('link', { name: 'Pesquisar', exact: true });
      await expect(search).toHaveAttribute('href', '/explore');
      await search.click();
      await expect(page).toHaveURL(/\/explore$/);
      await page.goBack();
    }
    await scan();
    const prompt = async (label: RegExp, context: string) => {
      const trigger = page.getByRole('button', { name: label }).first();
      await trigger.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Entre para participar' });
      await expect(dialog).toContainText(context);
      await expect(dialog.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
        'href',
        '/select-role'
      );
      await expect(dialog.getByRole('link', { name: 'Entrar', exact: true })).toHaveAttribute(
        'href',
        '/login'
      );
      await scan();
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    };
    await prompt(/^Seguir$/, 'seguir missionários');
    await prompt(/^Ofertar$/, 'doar para este missionário');
    await page.getByRole('button', { name: 'Entrar em contato' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    const report = async (target: string) => {
      const trigger = page
        .getByRole('button', { name: new RegExp(`Mais opções .* ${target}`) })
        .first();
      await trigger.click();
      await page.getByRole('menuitem', { name: 'Denunciar' }).click();
      const dialog = page.getByRole('dialog', { name: 'Entre para participar' });
      await expect(dialog).toContainText('denunciar');
      await dialog.getByRole('button', { name: 'Continuar navegando' }).click();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    };
    await report('perfil');
    await page.getByRole('tab', { name: /postagens/i }).click();
    await prompt(/Curtir postagem/, 'curtir postagens');
    await prompt(/Salvar postagem/, 'salvar postagens');
    await prompt(/Orar ·/, 'registrar orações');
    await report('postagem');
    await page.getByRole('tab', { name: /projetos/i }).click();
    await report('projeto');
    await page.getByRole('tab', { name: /campanha/i }).click();
    await expect(page.getByRole('button', { name: /ofertar na campanha/i })).toBeVisible();
    await scan();
    await page.goto('/profile/missionary/samuel_missionary');
    await prompt(/^Seguir$/, 'seguir missionários');
    await prompt(/^Ofertar$/, 'doar para este missionário');
    await page.getByRole('tab', { name: /postagens/i }).click();
    await prompt(/Curtir postagem/, 'curtir postagens');
    await prompt(/Salvar postagem/, 'salvar postagens');
    await prompt(/Orar ·/, 'registrar orações');
    await page.goto('/campaign/campanha-educacao-esperanca');
    await expect(page.locator('main')).toBeVisible();
  }
  expect(writes).toEqual([]);
});
