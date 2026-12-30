import { randomInt } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { expectNoViolations } from './support/accessibility';
import {
  ACCOUNT_PASSWORD,
  approveMissionary,
  createAdmin,
  createPendingMissionary,
  login,
  loginRefused,
  publicSupporter,
} from './support/accounts';
import { settleAll } from '../src/lib/settleAll';
import { isSessionCookie } from './support/browserSession';
import { E2E_DATABASE, psqlQuery } from './support/stack.mjs';

/**
 * Sign-up from the first field to the public profile against the real API: a
 * supporter is ready at once, a missionary waits for an administrator
 * (backend ADR-0048).
 */

const visible = <T extends { filter: (o: { visible: boolean }) => T }>(locator: T) =>
  locator.filter({ visible: true });

const field = (page: Page, name: RegExp) => visible(page.getByRole('textbox', { name }));
const heading = (page: Page) => visible(page.getByRole('heading', { level: 2 }));

function person(prefix: string) {
  const username = `${prefix}_${Date.now().toString(36)}${randomInt(1000, 9999)}`;
  return {
    username,
    email: `${username}@missionapp.test`,
    fullName: `Pessoa ${username}`,
    phone: `219${String(randomInt(10_000_000, 99_999_999))}`,
  };
}

type Person = ReturnType<typeof person>;

async function fillPersonalData(page: Page, { fullName, email, phone }: Person) {
  await field(page, /nome completo/i).fill(fullName);
  await field(page, /^e-mail/i).fill(email);
  await field(page, /confirmar e-mail/i).fill(email);
  await field(page, /data de nascimento/i).fill('10051990');
  await visible(page.getByRole('radio', { name: 'Feminino' })).check();
  await field(page, /telefone/i).fill(phone);
}

async function finish(page: Page, { username }: Person) {
  await expect(heading(page)).toContainText('Dados de acesso');
  await field(page, /nome de usuário/i).fill(username);
  await visible(page.getByLabel(/^senha/i)).fill(ACCOUNT_PASSWORD);
  await visible(page.getByLabel(/confirmar senha/i)).fill(ACCOUNT_PASSWORD);
  await visible(page.getByRole('button', { name: 'Finalizar cadastro' })).click();
  await expect(heading(page)).toHaveText('Cadastro realizado!');
  await expect(heading(page)).toBeFocused();
}

const authCookies = async (page: Page) =>
  (await page.context().cookies()).filter(({ name }) => isSessionCookie(name));

const PENDING_MESSAGE =
  'Seu cadastro ainda está em análise. Avisaremos por e-mail quando o acesso for liberado.';

/** Picks the first result of a catalog search. */
async function pick(page: Page, name: RegExp, term: string, option: string) {
  await visible(page.getByRole('combobox', { name })).pressSequentially(term, { delay: 30 });
  await visible(page.getByRole('option', { name: option })).click();
}

test.describe('Cadastro e aprovação (backend real)', () => {
  test('a supporter signs up, is signed in and has a public profile', async ({ page, request }) => {
    const supporter = person('apo');
    await page.goto('/register/supporters');
    await fillPersonalData(page, supporter);
    await visible(page.getByRole('button', { name: 'Continuar' })).click();
    await finish(page, supporter);

    await expect(page.getByText('Sua conta está pronta e você já está conectado.')).toBeVisible();
    await expect(page.getByText(/confirme seu e-mail|7 dias/i)).toHaveCount(0);
    await expectNoViolations(page);
    const wentToLogin: string[] = [];
    page.on('request', (sent) => {
      if (new URL(sent.url()).searchParams.has('next')) wentToLogin.push(sent.url());
    });
    await page.getByRole('link', { name: 'Ir para meu perfil' }).click();
    // The address alone is not enough: the page may still send a visitor to the login.
    await expect(visible(page.getByRole('button', { name: 'Abrir menu do perfil' }))).toBeVisible();
    await expect(page).toHaveURL(/\/profile\/supporter/);
    expect(wentToLogin).toEqual([]);
    expect(await authCookies(page)).toHaveLength(2);

    expect(await publicSupporter(request, supporter.username)).toMatchObject({
      username: supporter.username,
      fullName: supporter.fullName,
    });
  });

  test('a supporter who adds a church outside the catalog finishes the sign-up', async ({
    page,
  }) => {
    const supporter = person('igr');
    const church = `Igreja ${supporter.username}`;
    await page.goto('/register/supporters');
    await fillPersonalData(page, supporter);
    await pick(page, /comunidade de fé/i, church, 'Adicionar Comunidade de Fé');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('textbox', { name: /^nome(\s*\*)?$/i })).toHaveValue(church);
    await dialog.getByRole('textbox', { name: /^país/i }).fill('Brasil');
    await dialog.getByRole('textbox', { name: /^estado/i }).fill('RJ');
    await dialog.getByRole('textbox', { name: /^cidade/i }).fill('Niterói');
    await dialog.getByRole('textbox', { name: /nome do pastor/i }).fill('Pr. Ana');
    await dialog.getByRole('textbox', { name: /telefone da igreja/i }).fill('2134567890');
    await dialog.getByRole('textbox', { name: /telefone do pastor/i }).fill('21987654321');
    await dialog.getByRole('button', { name: /^salvar$/i }).click();
    await expect(dialog).toBeHidden();
    await visible(page.getByRole('button', { name: 'Continuar' })).click();

    // The church is registered by the person who has just been signed in by the same form.
    const registered = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/api/faith-communities')
    );
    await finish(page, supporter);
    expect(await (await registered).text()).toContain(church);
  });

  test('two different e-mails stop the sign-up at the field, until they match', async ({
    page,
  }) => {
    const supporter = person('dif');
    await page.goto('/register/supporters');
    await fillPersonalData(page, supporter);
    const confirmation = field(page, /confirmar e-mail/i);
    await confirmation.fill(`x${supporter.email}`);
    await visible(page.getByRole('button', { name: 'Continuar' })).click();

    const summary = visible(page.getByRole('alert')).filter({ hasText: 'Corrija 1 campo' });
    await expect(summary).toBeFocused();
    await expect(confirmation).toHaveAccessibleDescription('Os e-mails precisam ser iguais');
    await summary.getByRole('button', { name: /^Confirmar e-mail:/ }).click();
    await expect(confirmation).toBeFocused();

    await confirmation.fill(supporter.email.toUpperCase());
    await visible(page.getByRole('button', { name: 'Continuar' })).click();
    await expect(heading(page)).toContainText('Dados de acesso');
  });

  test('a missionary waits without a session, is approved and then signs in', async ({
    page,
    request,
    browser,
  }) => {
    test.slow();
    const missionary = person('mis');
    await page.goto('/register/missionaries');
    await fillPersonalData(page, missionary);
    await field(page, /cpf ou passaporte/i).fill(`AB${randomInt(1_000_000, 9_999_999)}`);
    await visible(page.getByRole('button', { name: 'Continuar' })).click();
    await expect(heading(page)).toContainText('Dados ministeriais');
    await pick(page, /agência missionária/i, 'jocum', 'JOCUM Brasil (Jovens Com Uma Missão)');
    await field(page, /projeto ou atuação/i).fill('Alfabetização de adultos');
    await pick(page, /comunidade de fé/i, 'lagoinha', 'Igreja Batista da Lagoinha');
    await visible(page.getByRole('button', { name: 'Continuar' })).click();
    await finish(page, missionary);

    await expect(page.getByText('Aguardando aprovação')).toBeVisible();
    await expect(page.getByText(/^Nossa equipe vai analisar/)).toHaveText(
      `Nossa equipe vai analisar suas informações. Quando o acesso for liberado, avisaremos em ${missionary.email}. Até lá, não é possível entrar.`
    );
    await expect(page.getByRole('link', { name: 'missionapp.faithtech@gmail.com' })).toBeVisible();
    await expect(page.getByRole('link', { name: /ir para login|meu perfil/i })).toHaveCount(0);
    await expectNoViolations(page);
    expect(await authCookies(page)).toEqual([]);

    // Only the right password tells that the account is waiting.
    const waiting = await loginRefused(page, missionary.email, ACCOUNT_PASSWORD);
    await expect(waiting).toHaveText(PENDING_MESSAGE);
    expect(await authCookies(page)).toEqual([]);
    const wrong = await loginRefused(page, missionary.email, 'Errada@123');
    await expect(wrong).not.toContainText('análise');

    const visitor = await browser.newContext();
    const profile = await visitor.newPage();
    await profile.goto(`/user/${missionary.username}`);
    await expect(
      visible(profile.getByRole('heading', { level: 1, name: 'Página não encontrada' }))
    ).toBeVisible();

    const id = psqlQuery(
      `SELECT m.id FROM missionaries m JOIN users u ON u.id = m.user_id WHERE u.username = '${missionary.username}'`,
      E2E_DATABASE
    );
    await approveMissionary(request, id);

    await login(page, missionary.email, ACCOUNT_PASSWORD);
    // The "not found" seen above is forgotten in seconds, not kept for the day.
    await expect(async () => {
      await profile.goto(`/user/${missionary.username}`);
      await expect(
        visible(profile.getByRole('heading', { name: missionary.fullName })).first()
      ).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 35_000 });
    await visitor.close();
  });

  test('approving twice changes nothing and leaves one record and one notice', async ({
    request,
  }) => {
    const { missionaryId, username } = await createPendingMissionary(request);
    await settleAll([
      approveMissionary(request, missionaryId),
      approveMissionary(request, missionaryId),
    ]);

    const count = (sql: string) => Number(psqlQuery(sql, E2E_DATABASE));
    const user = `(SELECT id FROM users WHERE username = '${username}')`;
    expect(
      count(
        `SELECT count(*) FROM user_action_audits WHERE target_id = ${user} AND action_type = 'MEMBERSHIP_APPROVED'`
      )
    ).toBe(1);
    expect(
      count(
        `SELECT count(*) FROM security_notifications WHERE user_id = ${user} AND event_type = 'MISSIONARY_APPROVED'`
      )
    ).toBe(1);
  });
});

test.describe('Tela de aprovação (backend real)', () => {
  test('an administrator approves one missionary with the password, who then signs in', async ({
    page,
    request,
    browser,
  }) => {
    const missionary = await createPendingMissionary(request);
    const admin = await createAdmin(request);
    const status = () =>
      psqlQuery(
        `SELECT status FROM missionaries WHERE id = '${missionary.missionaryId}'`,
        E2E_DATABASE
      );
    await login(page, admin.email, admin.password);
    const item = page.getByRole('listitem').filter({ hasText: `@${missionary.username}` });
    await expect(item).toBeVisible();
    await expectNoViolations(page);

    await item.getByRole('button', { name: /^Aprovar cadastro de/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Aprovar cadastro' });
    const password = dialog.locator('input[autocomplete="current-password"]');
    const confirm = dialog.getByRole('button', { name: 'Aprovar cadastro' });
    await password.fill('Errada@123');
    await confirm.click();
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expectNoViolations(page);
    expect(status()).toBe('PENDING_APPROVAL');

    await password.fill(admin.password);
    await confirm.click();
    await expect(page.getByText(/^Cadastro aprovado\. Avisaremos/)).toBeVisible();
    await expect(dialog).not.toBeVisible();
    await expect(item).toHaveCount(0);
    expect(status()).not.toBe('PENDING_APPROVAL');

    const theirs = await browser.newContext();
    await login(await theirs.newPage(), missionary.email, missionary.password);
    await theirs.close();
  });

  test('an approval captured on the way is useless in another browser', async ({
    page,
    request,
    browser,
  }) => {
    const missionary = await createPendingMissionary(request);
    const admin = await createAdmin(request);
    await login(page, admin.email, admin.password);
    // The request is kept from the server: only its copy will arrive.
    let captured: { url: string; headers: Record<string, string>; body: string } | undefined;
    await page.route('**/approval', async (route) => {
      const sent = route.request();
      captured = { url: sent.url(), headers: await sent.allHeaders(), body: sent.postData()! };
      await route.abort();
    });
    const item = page.getByRole('listitem').filter({ hasText: `@${missionary.username}` });
    await item.getByRole('button', { name: /^Aprovar cadastro de/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Aprovar cadastro' });
    await dialog.locator('input[autocomplete="current-password"]').fill(admin.password);
    await dialog.getByRole('button', { name: 'Aprovar cadastro' }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();

    const stranger = await browser.newContext();
    const { cookie: _cookie, ...headers } = Object.fromEntries(
      Object.entries(captured!.headers).filter(([name]) => !name.startsWith(':'))
    );
    const replay = await stranger.request.post(captured!.url, { headers, data: captured!.body });
    expect([401, 403]).toContain(replay.status());
    await stranger.close();
    expect(
      psqlQuery(
        `SELECT status FROM missionaries WHERE id = '${missionary.missionaryId}'`,
        E2E_DATABASE
      )
    ).toBe('PENDING_APPROVAL');
  });
});

test.describe('Telas com dados de exemplo (backend real)', () => {
  test('a campaign page offers no donation and shows no Pix key', async ({ page }) => {
    await page.goto('/campaign/campanha-educacao-esperanca');
    await expect(visible(page.getByRole('heading', { level: 1 }))).toBeVisible();
    await expect(page.getByRole('button', { name: /ofertar/i })).toHaveCount(0);
    await expect(page.getByText(/chave pix|exemplo@/i)).toHaveCount(0);
  });
});
