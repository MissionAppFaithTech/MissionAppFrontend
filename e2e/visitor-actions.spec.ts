import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Locator, type Page, type TestInfo } from '@playwright/test';

/**
 * RF 1.4 / 1.4.1 / 6.3 / 10.3: a visitor reads every public page and is asked
 * to log in only to interact (follow, like, save, pray, report). Giving needs
 * no account. Nothing is ever written. Both themes, desktop and phone (down to
 * 320 px, NF 6.1), keyboard only, axe on every state.
 */

const PROFILE = '/user/samuel_missionary';
const LOGIN_BACK_HERE = `/login?next=${encodeURIComponent(PROFILE)}`;

async function settle(page: Page) {
  const dialog = page.locator('.MuiDialog-container').filter({ visible: true });
  if (await dialog.count()) await expect(dialog.first()).toHaveCSS('opacity', '1');
  await page.waitForFunction(
    () => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]')
  );
}

async function scan(page: Page, testInfo: TestInfo) {
  await settle(page);
  const result = await new AxeBuilder({ page })
    // Third-party video players are audited separately; this scan covers our document.
    .exclude('iframe')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (testInfo.project.name !== 'Mobile Chrome') return;
  await page.setViewportSize({ width: 320, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const control of await page.getByRole('dialog').getByRole('link').all()) {
    const box = await control.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await page.setViewportSize({ width: 360, height: 900 });
}

/** Activates `trigger` by keyboard and checks the login prompt, then dismisses it. */
async function expectLoginPrompt(
  page: Page,
  testInfo: TestInfo,
  trigger: Locator,
  action: string,
  focusBackTo: Locator = trigger
) {
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Entre para continuar' });
  await expect(dialog).toContainText(`Para ${action}, entre na sua conta`);
  await expect(dialog.getByRole('link', { name: 'Entrar' })).toBeFocused();
  await expect(dialog.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
    'href',
    LOGIN_BACK_HERE
  );
  await expect(dialog.getByRole('link', { name: 'Criar conta' })).toHaveAttribute(
    'href',
    '/select-role'
  );
  await scan(page, testInfo);
  // Focus stays inside the dialog (WCAG 2.4.3).
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(focusBackTo).toBeFocused();
}

async function expectReportPrompt(page: Page, testInfo: TestInfo, label: string, action: string) {
  const kebab = page.getByRole('button', { name: label }).filter({ visible: true }).first();
  await kebab.click();
  const item = page.getByRole('menuitem', { name: 'Denunciar' });
  await expectLoginPrompt(page, testInfo, item, action, kebab);
  await expect(page.getByRole('dialog', { name: 'Denunciar' })).toHaveCount(0);
}

async function expectDonationOpen(page: Page, trigger: Locator) {
  await trigger.click();
  const dialog = page.getByRole('dialog').filter({ hasText: /ofertar na missão/i });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/chave pix/i).first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Entre para continuar' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

for (const theme of ['light', 'dark'] as const) {
  test(`visitor reads everything, gives freely and is asked to log in only to interact (${theme})`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({
      width: testInfo.project.name === 'Mobile Chrome' ? 360 : 1280,
      height: 900,
    });
    const writes: string[] = [];
    // Only our origin: the embedded YouTube player posts its own telemetry.
    const appOrigin = new URL(testInfo.project.use.baseURL!).origin;
    page.on('request', (request) => {
      if (
        new URL(request.url()).origin === appOrigin &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())
      )
        writes.push(`${request.method()} ${request.url()}`);
    });
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);

    // Landing (RF 6.3): sign up in sight, and the platform in read mode.
    await page.goto('/');
    if (testInfo.project.name !== 'Mobile Chrome')
      await expect(
        page.getByRole('banner').getByRole('link', { name: 'Cadastre-se' })
      ).toHaveAttribute('href', '/select-role');
    const getToKnow = page.getByRole('link', { name: 'Conhecer a plataforma' });
    await expect(getToKnow).toHaveAttribute('href', '/explore');
    await getToKnow.click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.getByRole('heading', { name: 'Navegação & Descoberta' })).toBeVisible();
    // The role switcher is a local design aid, never shown in a build.
    await expect(
      page.getByRole('region', { name: 'Controle de visualização do usuário' })
    ).toHaveCount(0);
    await scan(page, testInfo);

    // Public profile: the same page for everyone.
    await page.goto(PROFILE);
    await expect(page.getByRole('heading', { level: 1, name: 'Samuel Mendonça' })).toBeVisible();
    if (testInfo.project.name === 'Mobile Chrome') {
      const search = page.getByRole('link', { name: 'Pesquisar', exact: true });
      await expect(search).toHaveAttribute('href', '/explore');
    }
    await scan(page, testInfo);

    await expectLoginPrompt(
      page,
      testInfo,
      page.getByRole('button', { name: 'Seguir', exact: true }),
      'seguir este missionário'
    );
    await expectDonationOpen(page, page.getByRole('button', { name: 'Ofertar', exact: true }));
    await page.getByRole('button', { name: 'Entrar em contato' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expectReportPrompt(page, testInfo, 'Mais opções do perfil', 'denunciar este perfil');

    await page.getByRole('tab', { name: /postagens/i }).click();
    await expect(page.getByText(/inauguramos a sala de leitura/i)).toBeVisible();
    const firstPost = page.getByRole('article').first();
    await expectLoginPrompt(
      page,
      testInfo,
      firstPost.getByRole('button', { name: /curtir postagem/i }),
      'curtir esta postagem'
    );
    await expectLoginPrompt(
      page,
      testInfo,
      firstPost.getByRole('button', { name: 'Salvar postagem' }),
      'salvar esta postagem'
    );
    await expectLoginPrompt(
      page,
      testInfo,
      firstPost.getByRole('button', { name: /orar ·/i }),
      'dizer que está orando por esta postagem'
    );
    await expectReportPrompt(page, testInfo, 'Mais opções da postagem', 'denunciar esta postagem');

    await page.getByRole('tab', { name: /projetos/i }).click();
    await expect(
      page.getByRole('heading', { name: 'Escola Esperança na Comunidade' })
    ).toBeVisible();
    await expectDonationOpen(
      page,
      page
        .getByRole('button', { name: /^ofertar$/i })
        .filter({ visible: true })
        .last()
    );
    await expectReportPrompt(page, testInfo, 'Mais opções do projeto', 'denunciar este projeto');

    await page.getByRole('tab', { name: /campanha/i }).click();
    await expect(page.getByRole('link', { name: /ver página da campanha/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /ofertar na campanha/i })).toHaveCount(0);
    await scan(page, testInfo);

    // The old supporter address now lands on the one public profile.
    await page.goto('/profile/missionary/samuel_missionary');
    await expect(page).toHaveURL(new RegExp(`${PROFILE}$`));

    // Nothing a visitor did reached the BFF or a Server Action.
    expect(writes).toEqual([]);
  });
}
