import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createMissionary, login } from './support/accounts';
import { E2E_DATABASE, psqlQuery } from './support/stack.mjs';

/**
 * End-to-end donations flow against the real AdonisJS backend + Postgres
 * (KMS AES-256-GCM at-rest encryption, password-gated method edits, audit log,
 * and public on-demand no-store modal with masked CPF).
 */
test.describe('Configurações Financeiras e Doação Pública (backend real)', () => {
  test('missionary configures PIX + bank transfer, updates message without password, and anonymous visitor sees masked public modal', async ({
    browser,
    page,
    request,
  }) => {
    const account = await createMissionary(request);
    await login(page, account.email, account.password);

    // 1. Fresh missionary starts with Status: Pendente
    await page.goto('/profile/financial-settings');
    await expect(
      page.getByRole('heading', { level: 1, name: /configurações financeiras/i })
    ).toBeVisible();
    await expect(page.getByText(/status: pendente/i).filter({ visible: true })).toBeVisible();

    // 2. Fill supporter message, enable PIX and Bank Transfer (valid módulo-11 CPF + 3-digit COMPE)
    await page
      .getByLabel(/mensagem de gratidão e direcionamento/i)
      .fill('Sua oferta sustenta a obra missionária local!');

    await page.getByRole('switch', { name: 'Doação via Pix Simples Desativado' }).click();
    await page
      .getByRole('textbox', { name: 'Chave Pix' })
      .fill(`ofertas.${account.username}@missao.org`);

    await page
      .getByRole('switch', {
        name: 'Transferência Bancária (TED / DOC / Mesma Instituição) Desativado',
      })
      .click();
    await page.getByLabel(/instituição bancária/i).fill('Banco do Brasil');
    await page.getByLabel(/código do banco/i).fill('001');
    await page.getByLabel(/^agência/i).fill('1234-5');
    await page.getByLabel(/número da conta com dígito/i).fill('98765-4');
    await page.getByLabel(/nome completo do titular/i).fill('Missionário Teste Real');
    await page.getByLabel(/cpf \/ cnpj do titular/i).fill('529.982.247-25');

    // 3. Submit -> password confirmation dialog required for financial methods
    await page.getByRole('button', { name: /salvar configurações/i }).click();
    const confirmDialog = page.getByRole('dialog', { name: /confirmar alteração financeira/i });
    await expect(confirmDialog).toBeVisible();

    await confirmDialog.getByLabel(/^Senha atual/).fill(account.password);
    await confirmDialog.getByRole('button', { name: /confirmar e salvar/i }).click();
    await expect(confirmDialog).toBeHidden();

    await expect(page.getByText(/status: ativo/i).filter({ visible: true })).toBeVisible();

    // Reload verifies database persistence & KMS decryption roundtrip
    await page.reload();
    await page.waitForFunction(
      () => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]')
    );
    await expect(page.getByRole('textbox', { name: 'Chave Pix' })).toHaveValue(
      `ofertas.${account.username}@missao.org`
    );
    await expect(page.getByRole('textbox', { name: /cpf \/ cnpj do titular/i })).toHaveValue(
      '52998224725'
    );

    // 4. Editing ONLY supporter message succeeds without password prompt
    await page
      .getByRole('textbox', { name: /mensagem de gratidão e direcionamento/i })
      .fill('Gratidão por cada oração e oferta!');
    await page.getByRole('button', { name: /salvar configurações/i }).click();
    await expect(page.getByRole('dialog', { name: /confirmar alteração financeira/i })).toHaveCount(
      0
    );
    await expect(
      page.getByText(/configurações financeiras salvas com sucesso!/i).filter({ visible: true })
    ).toBeVisible();

    // Axe accessibility check on missionary settings page
    const settingsAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(settingsAxe.violations).toEqual([]);

    // 5. Anonymous visitor opens /user/:username and clicks "Ofertar" -> masked public modal
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    try {
      await guestPage.goto(`/user/${account.username}`);
      await guestPage
        .getByRole('button', { name: /^Ofertar$/ })
        .filter({ visible: true })
        .first()
        .click();

      const modal = guestPage.getByRole('dialog');
      await expect(modal.getByRole('heading', { name: /ofertar na missão/i })).toBeVisible();
      await expect(modal.getByText(`ofertas.${account.username}@missao.org`)).toBeVisible();
      await expect(modal.getByText(/Gratidão por cada oração e oferta!/)).toBeVisible();

      await modal.getByRole('tab', { name: /transferência bancária/i }).click();
      await expect(modal.getByText('001 - Banco do Brasil')).toBeVisible();
      await expect(modal.getByText('***.982.247-**')).toBeVisible();
      await expect(modal.getByText('529.982.247-25')).toHaveCount(0);
      await expect(modal.getByText('52998224725')).toHaveCount(0);

      const modalAxe = await new AxeBuilder({ page: guestPage })
        .include('[role="dialog"]')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(modalAxe.violations).toEqual([]);
    } finally {
      await guestContext.close();
    }
  });

  test('two open tabs: the second one saves nothing, reloads for review and then saves', async ({
    page,
    request,
  }) => {
    const account = await createMissionary(request);
    await login(page, account.email, account.password);
    const second = await page.context().newPage();
    const pixKey = (tab: Page) => tab.getByRole('textbox', { name: 'Chave Pix' });
    const savePix = async (tab: Page, key: string) => {
      await pixKey(tab).fill(key);
      await tab.getByRole('button', { name: /salvar configurações/i }).click();
      const dialog = tab.getByRole('dialog', { name: /confirmar alteração financeira/i });
      await dialog.getByLabel(/^Senha atual/).fill(account.password);
      await dialog.getByRole('button', { name: /confirmar e salvar/i }).click();
      await expect(dialog).toBeHidden();
    };
    for (const tab of [page, second]) {
      await tab.goto('/profile/financial-settings');
      await tab.getByRole('switch', { name: 'Doação via Pix Simples Desativado' }).click();
    }

    await savePix(page, 'primeira@missao.org');
    await expect(page.getByText(/salvas com sucesso/i).filter({ visible: true })).toBeVisible();
    await savePix(second, 'segunda@missao.org');

    const notice = second.getByRole('alert').filter({ hasText: 'mudaram desde que você abriu' });
    await expect(notice).toBeFocused();
    await expect(pixKey(second)).toHaveValue('primeira@missao.org');
    const count = (table: string, where: string) =>
      Number(
        psqlQuery(
          `SELECT count(*) FROM ${table} WHERE ${where} = (SELECT id FROM users WHERE username = '${account.username}')`,
          E2E_DATABASE
        )
      );
    expect(
      count('user_action_audits', "action_type = 'DONATION_SETTINGS_UPDATED' AND target_id")
    ).toBe(1);
    expect(
      count('security_notifications', "event_type = 'DONATION_SETTINGS_UPDATED' AND user_id")
    ).toBe(1);

    await savePix(second, 'segunda@missao.org');
    await expect(second.getByText(/salvas com sucesso/i).filter({ visible: true })).toBeVisible();
    await page.reload();
    await expect(pixKey(page)).toHaveValue('segunda@missao.org');
  });

  test('a wrong password empties its field and saves nothing; the right one then saves', async ({
    page,
    request,
  }) => {
    const account = await createMissionary(request);
    await login(page, account.email, account.password);
    await page.goto('/profile/financial-settings');
    await page.getByRole('switch', { name: 'Doação via Pix Simples Desativado' }).click();
    await page.getByRole('textbox', { name: 'Chave Pix' }).fill('ofertas@missao.org');
    await page.getByRole('button', { name: /salvar configurações/i }).click();
    const dialog = page.getByRole('dialog', { name: /confirmar alteração financeira/i });
    const password = dialog.getByLabel(/^Senha atual/);

    await password.fill('Errada@123');
    await dialog.getByRole('button', { name: /confirmar e salvar/i }).click();
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expect(password).toHaveValue('');
    await expect(password).toBeFocused();

    await password.fill(account.password);
    await dialog.getByRole('button', { name: /confirmar e salvar/i }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(/status: ativo/i).filter({ visible: true })).toBeVisible();
  });
});
