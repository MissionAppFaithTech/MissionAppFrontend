import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { mockMissionarySession } from './support/session';

test.describe('Missionary Financial Settings E2E Flow', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await mockMissionarySession(page, page.context(), `e2e-financial-${testInfo.testId}`);
  });

  test('loads settings, previews masked CPF, saves message without password and PIX change with password', async ({
    page,
  }) => {
    // 1. Navigate directly to financial settings route
    await page.goto('/profile/financial-settings');

    // 2. Check Header & Status Badge loaded from backend
    await expect(
      page.getByRole('heading', { level: 1, name: /configurações financeiras/i })
    ).toBeVisible();
    await expect(page.getByText(/status: ativo/i).filter({ visible: true })).toBeVisible();
    await expect(page.getByText(/ambiente seguro/i).filter({ visible: true })).toBeVisible();

    // 3. Check PIX key loaded from API & ADR-0008 (no QR Code upload)
    const pixInput = page.getByRole('textbox', { name: 'Chave Pix' });
    await expect(pixInput).toHaveValue('samuel@missao.org');
    await expect(page.getByText(/qr code/i)).toHaveCount(0);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);

    // 4. Open Supporter Preview Modal and verify masked CPF + individual copy button (RF 12.1.2)
    await page.getByRole('button', { name: /visualizar prévia do apoiador/i }).click();
    const donationDialog = page.getByRole('dialog');
    await expect(donationDialog.getByRole('heading', { name: /ofertar na missão/i })).toBeVisible();
    await expect(donationDialog.getByRole('button', { name: /copiar chave pix/i })).toBeVisible();

    await donationDialog.getByRole('tab', { name: /transferência bancária/i }).click();
    await expect(donationDialog.getByText('***.982.247-**')).toBeVisible();
    await expect(donationDialog.getByText('529.982.247-25')).toHaveCount(0);
    await expect(donationDialog.getByRole('button', { name: 'Copiar Agência' })).toBeVisible();
    await expect(
      donationDialog.getByRole('button', { name: /copiar todos os dados bancários/i })
    ).toBeVisible();

    await donationDialog.getByRole('button', { name: /fechar/i }).click();
    await expect(donationDialog).toBeHidden();

    // 5. Editing ONLY supporter message saves directly without password dialog
    const messageInput = page.getByLabel(/mensagem de gratidão e direcionamento/i);
    await messageInput.fill('Nova mensagem atualizada aos mantenedores.');
    await page.getByRole('button', { name: /salvar configurações/i }).click();

    await expect(page.getByRole('dialog', { name: /confirmar alteração financeira/i })).toHaveCount(
      0
    );
    await expect(
      page.getByText(/configurações financeiras salvas com sucesso!/i).filter({ visible: true })
    ).toBeVisible();

    // 6. Editing PIX key requires currentPassword confirmation dialog
    await pixInput.fill('novo.pix@missao.org');
    await page.getByRole('button', { name: /salvar configurações/i }).click();

    const confirmDialog = page.getByRole('dialog', { name: /confirmar alteração financeira/i });
    await expect(confirmDialog).toBeVisible();

    // Wrong password stays in dialog with error
    await confirmDialog.getByLabel(/^Senha atual/).fill('SenhaErrada@1');
    await confirmDialog.getByRole('button', { name: /confirmar e salvar/i }).click();
    await expect(confirmDialog.getByText(/senha atual está incorreta/i)).toBeVisible();

    // Correct password succeeds and persists across reload
    await confirmDialog.getByLabel(/^Senha atual/).fill('Senha@123');
    await confirmDialog.getByRole('button', { name: /confirmar e salvar/i }).click();
    await expect(confirmDialog).toBeHidden();

    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Chave Pix' })).toHaveValue(
      'novo.pix@missao.org'
    );
    await expect(page.getByLabel(/mensagem de gratidão e direcionamento/i)).toHaveValue(
      'Nova mensagem atualizada aos mantenedores.'
    );
  });

  test('navigates to financial settings from the account menu', async ({ page }) => {
    await page.goto('/profile/impact-projects');

    await page.getByRole('button', { name: /abrir menu do perfil/i }).click();
    await page.getByRole('link', { name: /configurações financeiras/i }).click();

    await page.waitForURL('**/profile/financial-settings');
    await expect(
      page.getByRole('heading', { level: 1, name: /configurações financeiras/i })
    ).toBeVisible();

    const backBtn = page.getByRole('link', { name: /voltar para o perfil/i }).first();
    await expect(backBtn).toBeVisible();
    await backBtn.click();
    await page.waitForURL('**/profile/about');
    await expect(page).toHaveURL(/\/profile\/about/);
  });

  test('a refused save never hides the button to try again (WCAG 2.4.11)', async ({ page }) => {
    const message =
      'Esta alteração está temporariamente indisponível. Nada foi alterado. Tente novamente em instantes.';
    await page.route('**/api/missionaries/donation-settings', (route) =>
      route.fulfill({ status: 503, json: { code: 'E_AUTH_UNAVAILABLE', message } })
    );
    await page.goto('/profile/financial-settings');
    await page.getByLabel(/mensagem de gratidão e direcionamento/i).fill('Nova mensagem');
    const save = page.getByRole('button', { name: /salvar configurações/i });
    await save.click();

    const notice = page.getByRole('alert').filter({ hasText: 'Algo deu errado' });
    await expect(notice).toContainText(message);

    // The message stays until it is closed, so the button must be reachable beside it.
    await expect(async () => {
      const [button, toast] = [await save.boundingBox(), await notice.boundingBox()];
      const beside = button!.x >= toast!.x + toast!.width || button!.x + button!.width <= toast!.x;
      expect(beside || button!.y + button!.height <= toast!.y).toBe(true);
    }).toPass({ timeout: 3_000 });
    await save.click({ timeout: 3_000 });
  });

  test('passes WCAG 2.2 AA accessibility and 360px mobile-first zero overflow checks', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/profile/financial-settings');
    await expect(
      page.getByRole('heading', { level: 1, name: /configurações financeiras/i })
    ).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasHorizontalOverflow).toBe(false);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
});
