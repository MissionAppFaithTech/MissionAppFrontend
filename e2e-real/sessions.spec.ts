import type { BrowserContext, Cookie, Page, Route } from '@playwright/test';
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
  letTimePass,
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
    expect(renewals).toEqual(['refresh']);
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
      if (request.method() === 'POST' && request.url().endsWith('/donation-settings')) {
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

  test('copied cookies are useless in another browser, and the owner stays signed in', async ({
    page,
    context,
    browser,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const thief = await browser.newContext();
    await thief.addCookies(await sessionCookies(context));
    const stolen = countRenewals(thief);
    await endAccess(thief);
    const thiefPage = await thief.newPage();

    await thiefPage.goto('/profile/settings');

    await expect(thiefPage).toHaveURL(/\/login\?reason=expired/);
    expect(stolen).toEqual([]);
    expect(await sessionCookies(thief)).toEqual([]);
    expect(openSessions(account)).toBe(1);
    await thief.close();

    // The owner goes on as if nothing had happened.
    await openSettings(page);
    expect(openSessions(account)).toBe(1);
  });

  test('the key survives closing the page and no script can take it out', async ({
    page,
    context,
  }) => {
    await signedInMissionary(page);
    await page.close();
    const reopened = await context.newPage();
    await endAccess(context);
    await openSettings(reopened);

    const outcome = await reopened.evaluate(async () => {
      const opened = indexedDB.open('ma-keys');
      await new Promise((resolve) => (opened.onsuccess = resolve));
      const all = opened.result.transaction('keys').objectStore('keys').getAll();
      await new Promise((resolve) => (all.onsuccess = resolve));
      const [{ privateKey }] = all.result as { privateKey: CryptoKey }[];
      const taken = await crypto.subtle.exportKey('jwk', privateKey).then(
        () => 'taken',
        () => 'refused'
      );
      return { keys: all.result.length, extractable: privateKey.extractable, taken };
    });
    expect(outcome).toEqual({ keys: 1, extractable: false, taken: 'refused' });
  });

  test('without its key, the browser signs in again instead of making another key', async ({
    page,
    context,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.deleteDatabase('ma-keys');
          request.onsuccess = resolve;
          request.onblocked = resolve;
        })
    );
    await endAccess(context);

    await page.goto('/profile/settings');

    await expect(page).toHaveURL(/\/login\?reason=expired/);
    await login(page, account.email, account.password);
    await openSettings(page);
  });

  /** Cookies as they were before an answer that never reached the browser. */
  async function forgetAnswer(context: BrowserContext, before: Cookie[]) {
    await context.clearCookies({ name: /^__Host-ma-tokens-/ });
    await context.addCookies(before);
  }

  for (const { what, lose, steps } of [
    {
      what: 'the request never arrived',
      lose: async () => undefined,
      steps: ['refresh', 'refresh/check', 'refresh/resume'],
    },
    {
      what: 'the session was renewed and the answer got lost',
      lose: async (route: Route, context: BrowserContext) => {
        const before = await sessionCookies(context);
        expect((await route.fetch()).status()).toBe(200);
        await forgetAnswer(context, before);
      },
      steps: ['refresh', 'refresh/check', 'refresh/resume'],
    },
    {
      what: 'only the cookies arrived',
      lose: async (route: Route) => void (await route.fetch()),
      steps: ['refresh'],
    },
  ]) {
    test(`recovers by itself when ${what}`, async ({ page, context }) => {
      test.slow();
      const account = await signedInMissionary(page);
      const before = await endAccess(context);
      const renewals = countRenewals(context);
      await page.route('**/api/auth/refresh', async (route) => {
        await lose(route, context);
        await route.abort('connectionreset');
      });

      await openSettings(page);

      expect(renewals).toEqual(steps);
      expect(await currentSession(context)).toMatchObject({
        contextId: before.contextId,
        generation: before.generation + 1,
        loginAt: before.loginAt,
        exp: before.exp,
      });
      expect(openSessions(account)).toBe(1);
      expect(await page.evaluate(() => localStorage.getItem('ma:renewal-attempt'))).toBeNull();
    });
  }

  test('without a connection it waits, tries again only when asked, even after a reload', async ({
    page,
    context,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    await endAccess(context);
    const renewals = countRenewals(context);
    const lost = (route: Route) => route.abort('connectionreset');
    await page.route('**/api/auth/refresh', lost);
    await page.route('**/api/auth/refresh/resume', lost);
    // Without it too, or the page would learn that the services are up and look once by itself.
    await page.route('**/api/status', lost);

    await page.goto('/profile/settings');

    await expect(visible(page.getByText('Aguardando conexão'))).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    expect(await page.content()).not.toContain(account.username);
    await expectAccessible(page);
    expect(renewals).toEqual(['refresh', 'refresh/check', 'refresh/resume']);

    await page.reload();
    await expect(visible(page.getByText('Aguardando conexão'))).toBeVisible();
    expect(renewals.slice(3)).toEqual(['refresh/check']);

    await page.unroute('**/api/auth/refresh/resume');
    await expect(async () => {
      const again = visible(page.getByRole('button', { name: 'Tentar novamente' }));
      if (await again.isVisible()) await again.click({ timeout: 2_000 });
      await expect(settingsHeading(page).first()).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 40_000 });
    expect(renewals.filter((step) => step === 'refresh')).toHaveLength(1);
    expect(openSessions(account)).toBe(1);
  });

  test('a renewal recovered too late asks for a new sign-in, only in this browser', async ({
    page,
    context,
    browser,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const phone = await browser.newContext();
    await login(await phone.newPage(), account.email, account.password);
    await endAccess(context);
    await page.route('**/api/auth/refresh', async (route) => {
      const before = await sessionCookies(context);
      await route.fetch();
      // More than the 30 seconds of the recovery pass before the browser asks.
      await letTimePass(context, 31);
      await forgetAnswer(context, before);
      await route.abort('connectionreset');
    });

    await page.goto('/profile/settings');

    await expect(page).toHaveURL(/\/login\?reason=expired/);
    expect(await sessionCookies(context)).toEqual([]);
    await openSettings(phone.pages()[0]);
    await phone.close();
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

    // Nothing is pressed: the open tab finds out by itself and drops what was typed.
    await expect(page.getByText('A conta mudou em outra aba. Reabra a página.')).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    expect(await page.locator('body').innerText()).not.toContain('Mensagem da Ana');
    await expectAccessible(page);
    for (const account of [ana, bruno]) {
      expect(donationMessageOf(account)).toBe('');
    }
    // Ana's page must not sign Bruno out either.
    await openSettings(other);
    await page.getByRole('button', { name: 'Reabrir a página' }).click();
    await expect(page.getByLabel(/mensagem de gratidão e direcionamento/i)).toHaveValue('');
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

    await expect(page).toHaveURL(/\/auth\/session-conflict$/);
    const oldScreen = await context.newPage();
    await oldScreen.goto('/auth/session-conflict');
    const cleanIn = (tab: Page) =>
      visible(tab.getByRole('button', { name: 'Limpar sessão e entrar novamente' }));
    await expect(cleanIn(oldScreen)).toBeEnabled();
    const clean = cleanIn(page);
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
    const entered = await sessionCookies(context);

    // The other tab still shows the conflict: its button must not end the new session.
    await cleanIn(oldScreen).click();
    await expect(oldScreen).toHaveURL(/\/profile\//);
    expect(await sessionCookies(context)).toEqual(entered);
    await second.close();
  });

  test('two sign-ins of one person: the latest stays, without asking anything', async ({
    page,
    context,
  }) => {
    test.slow();
    const ana = await signedInMissionary(page);
    const older = await sessionCookies(context);
    await context.clearCookies();
    // The time of a sign-in counts in seconds.
    await page.waitForTimeout(1_100);
    await login(page, ana.email, ana.password);
    const latest = await sessionCookies(context);
    await context.addCookies(older);

    await page.goto('/profile/settings');

    await expect(settingsHeading(page).first()).toBeVisible();
    await expect(page).toHaveURL(/\/profile\/settings$/);
    const byName = (a: Cookie, b: Cookie) => a.name.localeCompare(b.name);
    expect((await sessionCookies(context)).sort(byName)).toEqual(latest.sort(byName));
  });

  test('two sign-ins copied to another browser: nothing is chosen or removed', async ({
    page,
    context,
    browser,
  }) => {
    test.slow();
    const ana = await signedInMissionary(page);
    const older = await sessionCookies(context);
    await context.clearCookies();
    await login(page, ana.email, ana.password);
    const thief = await browser.newContext();
    const copied = [...older, ...(await sessionCookies(context))];
    await thief.addCookies(copied);
    const stolen = await thief.newPage();

    await stolen.goto('/profile/settings');

    await expect(stolen).toHaveURL(/\/auth\/session-conflict$/);
    expect(await stolen.content()).not.toContain(ana.username);
    expect(await sessionCookies(thief)).toHaveLength(copied.length);
    expect(openSessions(ana)).toBe(2);
    await thief.close();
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

    // The other tab was not touched since.
    await expect(other).toHaveURL(/\/login\?reason=expired/);
    expect(donationMessageOf(account)).toBe('');
  });

  test('a page kept for the Back button comes back hidden until it is checked', async ({
    page,
    context,
  }) => {
    const account = await signedInMissionary(page);
    await openSettings(page);
    const email = visible(page.getByText(account.email)).first();
    // Playwright turns the real cache off: these are the events a browser sends around it.
    const transition = (type: 'pagehide' | 'pageshow') =>
      page.evaluate(
        (name) => window.dispatchEvent(new PageTransitionEvent(name, { persisted: true })),
        type
      );
    let release = () => {};
    let held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/auth/local-state', async (route) => {
      await held;
      await route.continue();
    });

    await transition('pagehide');
    await transition('pageshow');
    await expect(page.getByText(account.email).first()).toBeHidden();
    release();
    await expect(email).toBeVisible();

    held = Promise.resolve();
    await transition('pagehide');
    await context.clearCookies({ name: /^__Host-ma-/ });
    await transition('pageshow');
    await expect(page).toHaveURL(/\/login\?reason=expired/);
    await expect(page.getByText(account.email)).toHaveCount(0);
  });

  test('two tabs signing in at the same moment share one sign-in', async ({ page, context }) => {
    test.slow();
    let entries = 0;
    context.on('request', (request) => {
      if (request.url().endsWith('/api/auth/login')) entries += 1;
    });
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

    expect(entries).toBe(1);
    expect(await sessionCookies(context)).toHaveLength(2);
    expect(openSessions(account)).toBe(1);
    for (const tab of tabs) await openSettings(tab);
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
    const keys = await page.evaluate(async () => {
      const opened = indexedDB.open('ma-keys');
      await new Promise((resolve) => (opened.onsuccess = resolve));
      const count = opened.result.transaction('keys').objectStore('keys').count();
      await new Promise((resolve) => (count.onsuccess = resolve));
      return count.result;
    });
    expect(keys).toBe(0);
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

  // Refused before the API: it would answer 404, because there is no such project.
  const change = async (headers: Record<string, string>) => {
    const response = await page.request.delete(`/api/impact-projects/${NO_PROJECT}`, { headers });
    return [response.status(), (await response.json()).code];
  };
  const origin = new URL(page.url()).origin;
  const fromPage = { 'x-ma-context': contextId };
  expect(await change({ origin: 'https://evil.example', ...fromPage })).toEqual([
    403,
    'E_FORBIDDEN',
  ]);
  expect(await change({ origin })).toEqual([409, 'E_CONTEXT_CHANGED']);
  // Knowing the page is not enough: a change is also signed by its browser.
  expect(await change({ origin, ...fromPage })).toEqual([403, 'E_INVALID_SIGNATURE']);
  expect(
    query(`SELECT count(*) FROM impact_projects p JOIN missionaries m ON m.id = p.missionary_id
           JOIN users u ON u.id = m.user_id WHERE u.username = '${account.username}'`)
  ).toBe('0');
});
