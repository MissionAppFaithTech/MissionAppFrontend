import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './support/test';
import { settleAll } from '../src/lib/settleAll';
import {
  ACCOUNT_PASSWORD,
  createAdmin,
  createMissionary,
  createSupporter,
  login,
} from './support/accounts';
import {
  countRenewals,
  currentSession,
  endAccess,
  isSessionCookie,
  sessionCookies,
} from './support/browserSession';
import {
  donationMessageOf,
  expectAccessible,
  openSessions,
  openSettings,
  query,
  settingsHeading,
  signedInMissionary,
  visible,
} from './support/sessionSteps';

/**
 * Sessions seen from the browser, against the real API, PostgreSQL and session writer
 * (ADR-0010, backend ADR-0049).
 */
const NO_PROJECT = '01936f3e-1c2a-7b4d-8e5f-6a7b8c9d0e1f';

test.describe('Renovação da sessão', () => {
  test('after 90 minutes the page resumes by itself, with a neutral screen and no login form', async ({
    page,
    context,
  }) => {
    const account = await signedInMissionary(page);
    const before = await endAccess(context);
    const renewals = countRenewals(context);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/auth/refresh', async (route) => {
      await held;
      await route.continue();
    });

    await page.goto('/profile/settings');

    await expect(visible(page.getByText('Retomando sua sessão…'))).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    expect(await page.content()).not.toContain(account.username);
    await expectAccessible(page);

    release();
    await expect(settingsHeading(page).first()).toBeVisible();
    await expect(page).toHaveURL(/\/profile\/settings$/);
    expect(renewals).toHaveLength(1);
    const after = await currentSession(context);
    expect(after).toMatchObject({
      contextId: before.contextId,
      generation: before.generation + 1,
      loginAt: before.loginAt,
      exp: before.exp,
    });
    expect(after.refreshToken).not.toBe(before.refreshToken);
  });

  for (const { role, create, path, heading } of [
    {
      role: 'supporter',
      create: createSupporter,
      path: '/profile/supporter/settings',
      heading: 'Configurações de Conta',
    },
    { role: 'admin', create: createAdmin, path: '/admin', heading: 'Missionários cadastrados' },
  ]) {
    test(`resumes for the ${role} too, and keeps the role`, async ({ page, context }) => {
      const account = await create(page.request);
      await login(page, account.email, account.password);
      const before = await endAccess(context);

      await page.goto(path);

      await expect(visible(page.getByRole('heading', { name: heading })).first()).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      expect(await currentSession(context)).toMatchObject({
        role: before.role,
        generation: before.generation + 1,
      });
    });
  }

  test('five tabs opened together renew exactly once and all of them load', async ({
    page,
    context,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    await page.goto('about:blank');
    await endAccess(context);
    const renewals = countRenewals(context);
    const tabs = [page];
    while (tabs.length < 5) tabs.push(await context.newPage());

    await settleAll(tabs.map((tab) => openSettings(tab)));

    expect(renewals).toHaveLength(1);
    expect((await currentSession(context)).generation).toBe(1);
    expect(openSessions(account)).toBe(1);
  });

  test('a form filled in while the access ended is saved once, after one renewal', async ({
    page,
    context,
  }) => {
    const account = await signedInMissionary(page);
    await page.goto('/profile/financial-settings');
    const message = page.getByLabel(/mensagem de gratidão e direcionamento/i);
    await message.fill('Salvo depois da pausa');
    const renewals = countRenewals(context);
    await endAccess(context);
    // The page learned its deadline when it loaded: move its clock past it.
    await page.clock.install();
    await page.clock.setFixedTime(Date.now() + 91 * 60_000);
    let submissions = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/financial-settings')) {
        submissions += 1;
      }
    });

    await page.getByRole('button', { name: /salvar configurações/i }).click();

    await expect(
      visible(page.getByText('Configurações financeiras salvas com sucesso!')).first()
    ).toBeVisible();
    expect(donationMessageOf(account)).toBe('Salvo depois da pausa');
    expect(renewals).toHaveLength(1);
    expect(submissions).toBe(1);
  });

  test('a used token that comes back ends every session and says why, only there', async ({
    page,
    context,
    browser,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const copied = await sessionCookies(context);
    await endAccess(context);
    await openSettings(page);

    // Someone copied this browser's cookies before the renewal and tries to use them.
    const thief = await browser.newContext();
    await thief.addCookies(copied);
    await endAccess(thief);
    const thiefPage = await thief.newPage();
    await thiefPage.goto('/profile/settings');

    await expect(thiefPage).toHaveURL(/\/login\?reason=security/);
    await expect(
      visible(
        thiefPage.getByText(
          'Encerramos suas sessões por segurança. Entre novamente para continuar.'
        )
      )
    ).toBeVisible();
    await expectAccessible(thiefPage);
    expect(await sessionCookies(thief)).toEqual([]);
    expect(openSessions(account)).toBe(0);

    await page.goto('/profile/settings');
    await expect(page).toHaveURL(/\/login\?reason=expired/);
    expect(await sessionCookies(context)).toEqual([]);
    // The password still opens a new session.
    await login(page, account.email, account.password);
    await thief.close();
  });

  test('a lost answer is never sent again: the person signs in once more', async ({
    page,
    context,
  }) => {
    const account = await signedInMissionary(page);
    await endAccess(context);
    const renewals = countRenewals(context);
    await page.route('**/api/auth/refresh', (route) => route.abort('connectionreset'));

    await page.goto('/profile/settings');

    await expect(page).toHaveURL(/\/login\?reason=expired/);
    expect(renewals).toHaveLength(1);
    // Nothing reached the API: the account's other sessions are not punished.
    expect(openSessions(account)).toBe(1);
  });
});

test.describe('Conta trocada', () => {
  test('a form opened by Ana and sent after Bruno signed in changes nothing', async ({
    page,
    context,
  }) => {
    test.slow();
    const ana = await signedInMissionary(page);
    const bruno = await createMissionary(page.request);
    await page.goto('/profile/financial-settings');
    await page.getByLabel(/mensagem de gratidão e direcionamento/i).fill('Mensagem da Ana');

    const other = await context.newPage();
    await context.clearCookies({ name: /^__Host-ma-/ });
    await login(other, bruno.email, bruno.password);
    await page.getByRole('button', { name: /salvar configurações/i }).click();

    await expect(
      visible(page.getByText('A conta mudou em outra aba. Reabra a página.')).first()
    ).toBeVisible();
    for (const account of [ana, bruno]) {
      expect(donationMessageOf(account)).toBe('');
    }
    // Ana's page must not sign Bruno out either.
    await openSettings(other);
  });

  test('signing in over another account leaves one session, and ends the other', async ({
    page,
    context,
  }) => {
    test.slow();
    const bruno = await createMissionary(page.request);
    // The login form was already open when Ana signed in from another tab.
    const form = await context.newPage();
    await form.goto('/login');
    await form.waitForLoadState('networkidle');
    const ana = await signedInMissionary(page);
    await visible(form.getByRole('textbox', { name: 'E-mail' })).fill(bruno.email);
    await visible(form.getByRole('textbox', { name: 'Senha' })).fill(bruno.password);
    await visible(form.getByRole('button', { name: 'Entrar' })).click();
    await expect(form).toHaveURL(/\/profile\//);

    expect(await sessionCookies(context)).toHaveLength(2);
    expect(openSessions(ana)).toBe(0);
    expect(openSessions(bruno)).toBe(1);
  });

  test('two accounts in one browser: no private data, and one button that cleans it', async ({
    page,
    context,
    browser,
  }) => {
    test.slow();
    const ana = await signedInMissionary(page);
    const bruno = await createMissionary(page.request);
    const second = await browser.newContext();
    await login(await second.newPage(), bruno.email, bruno.password);
    await context.addCookies(await sessionCookies(second));

    await page.goto('/profile/settings');

    const clean = visible(page.getByRole('button', { name: 'Limpar sessão e entrar novamente' }));
    await expect(clean).toBeVisible();
    await expect(
      visible(page.getByText(/Encontramos sessões que não conseguimos identificar/))
    ).toBeFocused();
    const html = await page.content();
    expect(html).not.toContain(ana.username);
    expect(html).not.toContain(bruno.username);
    expect(Math.round((await clean.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    await expectAccessible(page);

    await clean.click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await sessionCookies(context)).toEqual([]);
    await login(page, ana.email, ana.password);
    await second.close();
  });
});

test.describe('Saída', () => {
  test('after signing out, the Back button and an open tab show nothing private', async ({
    page,
    context,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const other = await context.newPage();
    await other.goto('/profile/financial-settings');
    await other.getByLabel(/mensagem de gratidão e direcionamento/i).fill('Depois da saída');
    await openSettings(page);
    await expect(visible(page.getByText(account.email)).first()).toBeVisible();

    await visible(page.getByRole('button', { name: 'Abrir menu do perfil' })).click();
    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goBack();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(account.email)).toHaveCount(0);

    await other.getByRole('button', { name: /salvar configurações/i }).click();
    await expect(other).toHaveURL(/\/login\?reason=expired/);
    expect(donationMessageOf(account)).toBe('');
  });

  test('two tabs signing in at the same moment end with one session', async ({ page, context }) => {
    test.slow();
    const account = await createMissionary(page.request);
    const tabs = [page, await context.newPage()];
    for (const tab of tabs) {
      await tab.goto('/login');
      await tab.waitForLoadState('networkidle');
      await visible(tab.getByRole('textbox', { name: 'E-mail' })).fill(account.email);
      await visible(tab.getByRole('textbox', { name: 'Senha' })).fill(account.password);
    }

    await settleAll(
      tabs.map((tab) => visible(tab.getByRole('button', { name: 'Entrar' })).click())
    );
    for (const tab of tabs) await expect(tab).toHaveURL(/\/profile\//);

    expect(await sessionCookies(context)).toHaveLength(2);
    expect(openSessions(account)).toBe(1);
    await openSettings(page);
  });

  test('signing out works after the access ended and ends the session on the API', async ({
    page,
    context,
  }) => {
    const account = await signedInMissionary(page);
    await openSettings(page);
    await endAccess(context);
    const renewals = countRenewals(context);

    await visible(page.getByRole('button', { name: 'Abrir menu do perfil' })).click();
    await page.getByRole('button', { name: 'Sair da conta' }).click();

    await expect(page).toHaveURL(/\/login$/);
    expect(await sessionCookies(context)).toEqual([]);
    expect(openSessions(account)).toBe(0);
    expect(renewals).toEqual([]);
  });

  test('"Encerrar todas as sessões" signs the other browser out too', async ({ page, browser }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const phone = await browser.newContext();
    const phonePage = await phone.newPage();
    await login(phonePage, account.email, account.password);
    expect(openSessions(account)).toBe(2);

    await openSettings(page);
    await visible(page.getByRole('button', { name: 'Encerrar todas as sessões' })).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(openSessions(account)).toBe(0);

    await phonePage.goto('/profile/settings');
    await expect(phonePage).toHaveURL(/\/login\?reason=expired/);
    expect(await sessionCookies(phone)).toEqual([]);
    await phone.close();
  });
});

test('no token, proof or package ever reaches the page', async ({ page, context }) => {
  const seen: string[] = [];
  page.on('response', async (response) => {
    if (!response.url().startsWith(new URL(page.url()).origin)) return;
    const body = await response.text().catch(() => '');
    seen.push(body);
  });
  const account = await signedInMissionary(page);
  await openSettings(page);
  await endAccess(context);
  await openSettings(page);
  await page.waitForLoadState('networkidle');

  const session = await currentSession(context);
  const secrets = [session.accessToken, session.refreshToken, session.proofDigest];
  for (const { name, value, httpOnly, secure, sameSite, path } of await sessionCookies(context)) {
    expect({ name, httpOnly, secure, sameSite, path }).toEqual({
      name,
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
      path: '/',
    });
    secrets.push(value);
  }
  const inPage = await page.evaluate(() => ({
    cookie: document.cookie,
    stores: JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    html: document.documentElement.outerHTML,
  }));
  expect(inPage.cookie.split('; ').filter(isSessionCookie)).toEqual([]);
  const everything = [...seen, inPage.stores, inPage.html].join('\n');
  expect(everything).toContain(account.username);
  for (const secret of secrets) expect(everything).not.toContain(secret);
  expect(ACCOUNT_PASSWORD.length > 0 && everything.includes(ACCOUNT_PASSWORD)).toBe(false);
});

test('a private read or change without the page that opened it is refused', async ({
  page,
  context,
}: {
  page: Page;
  context: BrowserContext;
}) => {
  const account = await signedInMissionary(page);
  const { contextId } = await currentSession(context);
  const read = async (headers: Record<string, string>) =>
    (await page.request.get('/api/impact-projects', { headers })).status();
  expect(await read({})).toBe(409);
  expect(await read({ 'x-missionapp-context': contextId })).toBe(200);

  const change = async (headers: Record<string, string>) => {
    const response = await page.request.delete(`/api/impact-projects/${NO_PROJECT}`, { headers });
    return response.status();
  };
  const origin = new URL(page.url()).origin;
  expect(await change({ origin: 'https://evil.example', 'x-missionapp-context': contextId })).toBe(
    403
  );
  expect(await change({ origin })).toBe(409);
  // Past both guards, the API answers that there is no such project.
  expect(await change({ origin, 'x-missionapp-context': contextId })).toBe(404);
  expect(
    query(`SELECT count(*) FROM impact_projects p JOIN missionaries m ON m.id = p.missionary_id
           JOIN users u ON u.id = m.user_id WHERE u.username = '${account.username}'`)
  ).toBe('0');
});
