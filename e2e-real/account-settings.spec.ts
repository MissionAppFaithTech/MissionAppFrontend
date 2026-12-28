import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ACCOUNT_PASSWORD,
  createMissionary,
  createSupporter,
  login,
  loginRefused,
} from './support/accounts';

/**
 * Account settings (RF 15) against the real backend and database: every test
 * uses its own throwaway account, since they change credentials or close it.
 */

const visible = { visible: true } as const;
const NEW_PASSWORD = 'Nova@Senha2';

const settingsPath = (role: 'missionary' | 'supporter') =>
  role === 'missionary' ? '/profile/settings' : '/profile/supporter/settings';

async function openSettings(page: Page, role: 'missionary' | 'supporter') {
  await page.goto(settingsPath(role));
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: 'Credenciais de Acesso' })).toBeVisible();
}

const toast = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });

test.describe('Configurações de Conta (backend real)', () => {
  test('changes the login e-mail: both open browsers sign in again, only with the new one', async ({
    page,
    request,
    browser,
  }) => {
    const account = await createSupporter(request);
    const otherBrowser = await browser.newContext();
    const otherPage = await otherBrowser.newPage();
    await login(otherPage, account.email, account.password);
    await login(page, account.email, account.password);
    await openSettings(page, 'supporter');
    await expect(page.getByText(account.email).filter(visible).first()).toBeVisible();

    const credentials = page.getByRole('region', { name: 'Credenciais de Acesso' });
    const newEmail = `novo.${account.username}@missionapp.test`;

    // Wrong current password: the real backend refuses it on the field.
    await credentials.getByLabel(/^Novo E-mail/).fill(newEmail);
    await credentials.getByLabel(/^Senha Atual \(para confirmar\)/).fill('Errada@123');
    await credentials.getByRole('button', { name: /^Atualizar E-mail$/i }).click();
    const passwordField = credentials.getByLabel(/^Senha Atual \(para confirmar\)/);
    await expect(passwordField).toHaveAttribute('aria-invalid', 'true');
    await expect(passwordField).toBeFocused();

    await passwordField.fill(account.password);
    await credentials.getByRole('button', { name: /^Atualizar E-mail$/i }).click();
    await expect(toast(page, `E-mail de login alterado para ${newEmail}`)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    // Every session ended, on this browser and on the other one.
    for (const open of [page, otherPage]) {
      await open.goto(settingsPath('supporter'));
      await expect(open).toHaveURL(/\/login/);
    }
    await otherBrowser.close();

    await expect(await loginRefused(page, account.email, account.password)).toBeVisible();
    await login(page, newEmail, account.password);
  });

  test('refuses an e-mail already in use by another account', async ({ page, request }) => {
    const account = await createSupporter(request);
    const other = await createSupporter(request);
    await login(page, account.email, account.password);
    await openSettings(page, 'supporter');

    const credentials = page.getByRole('region', { name: 'Credenciais de Acesso' });
    await credentials.getByLabel(/^Novo E-mail/).fill(other.email);
    await credentials.getByLabel(/^Senha Atual \(para confirmar\)/).fill(account.password);
    await credentials.getByRole('button', { name: /^Atualizar E-mail$/i }).click();

    const email = credentials.getByLabel(/^Novo E-mail/);
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription(/já está em uso/);
  });

  test('changes the password, ends the session and only the new password logs in', async ({
    page,
    request,
  }) => {
    const account = await createSupporter(request);
    await login(page, account.email, account.password);
    await openSettings(page, 'supporter');

    const form = page.getByRole('form', { name: /^Redefinição de Senha$/i });
    // A wrong current password stays on the page, on its field.
    await form.getByLabel(/^Senha Atual\s*\*?$/).fill('Errada@123');
    await form.getByLabel(/^Nova Senha\s*\*?$/).fill(NEW_PASSWORD);
    await form.getByLabel(/^Confirmar Nova Senha/).fill(NEW_PASSWORD);
    await form.getByRole('button', { name: /^Alterar Senha$/i }).click();
    const current = form.getByLabel(/^Senha Atual\s*\*?$/);
    await expect(current).toHaveAccessibleDescription('A senha atual está incorreta.');
    await expect(page).toHaveURL(/\/settings$/);

    await current.fill(account.password);
    await form.getByRole('button', { name: /^Alterar Senha$/i }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(toast(page, /Senha alterada\. Enviamos um aviso de segurança/)).toBeVisible();

    // Every session ended: the old cookies no longer open the profile.
    await page.goto(settingsPath('supporter'));
    await expect(page).toHaveURL(/\/login/);

    await expect(await loginRefused(page, account.email, ACCOUNT_PASSWORD)).toBeVisible();
    await login(page, account.email, NEW_PASSWORD);
  });

  test('edits the linked faith community and the backend keeps every field', async ({
    page,
    request,
  }) => {
    const account = await createMissionary(request);
    await login(page, account.email, account.password);
    await openSettings(page, 'missionary');

    const section = page.getByRole('region', { name: 'Dados Eclesiásticos' });
    await section.getByRole('button', { name: 'Editar dados da comunidade' }).click();
    let dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Editar comunidade de fé' })).toBeVisible();
    await dialog.getByRole('textbox', { name: /^Nome do pastor/ }).fill('Pr. Lucas Silva');
    await dialog.getByRole('textbox', { name: /^Website/ }).fill('https://igreja.example.org');
    await dialog.getByRole('textbox', { name: /^Cidade/ }).fill('Maricá');
    await dialog.getByRole('button', { name: /^Salvar$/i }).click();
    await expect(dialog).toBeHidden();
    await expect(toast(page, 'Dados da comunidade de fé atualizados com sucesso!')).toBeVisible();

    // Reopened after a reload, the modal reads the saved community from the API.
    await page.reload();
    await page
      .getByRole('region', { name: 'Dados Eclesiásticos' })
      .getByRole('button', { name: 'Editar dados da comunidade' })
      .click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('textbox', { name: /^Nome do pastor/ })).toHaveValue(
      'Pr. Lucas Silva'
    );
    await expect(dialog.getByRole('textbox', { name: /^Cidade/ })).toHaveValue('Maricá');
    await expect(dialog.getByRole('textbox', { name: /^Website/ })).toHaveValue(
      'https://igreja.example.org'
    );
  });

  test('deactivates a missionary: public profile gone, login refused with the support notice', async ({
    page,
    request,
  }) => {
    const account = await createMissionary(request);
    await page.goto(`/user/${account.username}`);
    await expect(page.getByRole('heading', { name: /E2E mis/ }).first()).toBeVisible();

    await login(page, account.email, account.password);
    await openSettings(page, 'missionary');
    await page.getByRole('button', { name: 'Desativar Conta de Missionário' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirmar Desativação de Conta' });
    // Audit the settled dialog: mid fade-in, axe measures blended colors.
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running')
    );
    const axe = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);

    await dialog.getByLabel(/^Senha atual/).fill('Errada@123');
    await dialog.getByRole('button', { name: 'Desativar conta' }).click();
    await expect(dialog.getByLabel(/^Senha atual/)).toHaveAttribute('aria-invalid', 'true');

    await dialog.getByLabel(/^Senha atual/).fill(account.password);
    await dialog.getByRole('button', { name: 'Desativar conta' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(toast(page, /conta de missionário foi desativada/)).toBeVisible();

    // Streamed pages answer 200; the not-found page is what the visitor gets.
    await page.goto(`/user/${account.username}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Página não encontrada' }).filter(visible)
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /E2E mis/ })).toHaveCount(0);

    await expect(await loginRefused(page, account.email, account.password)).toHaveText(
      /Conta desativada\. Fale com o suporte para reativá-la\./
    );
  });

  test('deletes a supporter for good after the password and EXCLUIR', async ({ page, request }) => {
    const account = await createSupporter(request);
    await login(page, account.email, account.password);
    await openSettings(page, 'supporter');

    await page.getByRole('button', { name: 'Excluir Conta Definitivamente' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirmar Exclusão Definitiva' });
    await dialog.getByLabel(/^Senha atual/).fill(account.password);
    await dialog.getByLabel(/Digite EXCLUIR para confirmar/).fill('excluir');
    await dialog.getByRole('button', { name: 'Excluir conta definitivamente' }).click();
    await expect(dialog.getByLabel(/Digite EXCLUIR para confirmar/)).toHaveAttribute(
      'aria-invalid',
      'true'
    );

    await dialog.getByLabel(/Digite EXCLUIR para confirmar/).fill('EXCLUIR');
    await dialog.getByRole('button', { name: 'Excluir conta definitivamente' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(toast(page, 'Sua conta de apoiador foi excluída definitivamente.')).toBeVisible();

    await expect(await loginRefused(page, account.email, account.password)).toBeVisible();
  });
});
