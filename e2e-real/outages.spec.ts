import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { login } from './support/accounts';
import { countRenewals, currentSession, endAccess, sessionCookies } from './support/browserSession';
import { fault } from './support/faults.mjs';
import {
  donationMessageOf,
  expectAccessible,
  openSessions,
  openSettings,
  settingsHeading,
  signedInMissionary,
  visible,
} from './support/sessionSteps';

/**
 * What a person sees while a real service is down, and that nothing is lost when it
 * comes back. One at a time: every spec shares these services.
 */
test.describe.configure({ mode: 'default' });

test.afterEach(async () => {
  for (const service of ['writer', 'api', 'replay'] as const) await fault(service, 'restore');
});

const retry = (page: Page) => visible(page.getByRole('button', { name: 'Tentar novamente' }));
const restoring = (page: Page) =>
  visible(
    page.getByText(
      'Estamos restabelecendo o acesso. Você pode continuar vendo campanhas e ofertas.'
    )
  );

async function saveMessage(page: Page, message: string) {
  await page.goto('/profile/financial-settings');
  await page.getByLabel(/mensagem de gratidão e direcionamento/i).fill(message);
  await page.getByRole('button', { name: /salvar configurações/i }).click();
}

test('without the session writer, whoever is signed in keeps working', async ({
  page,
  browser,
}) => {
  test.slow();
  const account = await signedInMissionary(page);
  await fault('writer', 'refuse');

  await openSettings(page);
  await saveMessage(page, 'Salvo sem o escritor');
  await expect(
    visible(page.getByText('Configurações financeiras salvas com sucesso!')).first()
  ).toBeVisible();
  expect(donationMessageOf(account)).toBe('Salvo sem o escritor');

  const visitor = await browser.newContext();
  const visitorPage = await visitor.newPage();
  await visitorPage.goto(`/user/${account.username}`);
  await expect(visible(visitorPage.getByText(`@${account.username}`)).first()).toBeVisible();
  await visitor.close();
});

test('without the session writer, signing in waits, keeps the form and then works', async ({
  page,
  browser,
}) => {
  test.slow();
  const account = await signedInMissionary(page);
  const phone = await browser.newContext();
  const form = await phone.newPage();
  await form.goto('/login');
  await form.waitForLoadState('networkidle');
  await fault('writer', 'refuse');

  const email = visible(form.getByRole('textbox', { name: 'E-mail' }));
  await email.fill(account.email);
  await visible(form.getByRole('textbox', { name: 'Senha' })).fill(account.password);
  await visible(form.getByRole('button', { name: 'Entrar' })).click();

  await expect(
    visible(form.getByRole('alert')).filter({ hasText: /tente novamente em instantes/i })
  ).toBeVisible();
  await expect(email).toHaveValue(account.email);
  expect(await sessionCookies(phone)).toEqual([]);
  expect(openSessions(account)).toBe(1);

  await fault('writer', 'restore');
  await expect(async () => {
    await login(form, account.email, account.password);
  }).toPass({ timeout: 30_000 });
  expect(openSessions(account)).toBe(2);
  await phone.close();
});

for (const [service, where] of [
  ['writer', 'the session writer and the API'],
  ['api', 'the API and the site'],
] as const) {
  test(`an answer lost between ${where} is recovered without a password`, async ({
    page,
    context,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const before = await endAccess(context);
    const renewals = countRenewals(context);
    // The renewal is the first request that needs either of them.
    await page.route('**/api/auth/refresh', async (route) => {
      await fault(service, 'lose');
      await route.continue();
    });

    await openSettings(page);

    expect(renewals).toEqual(['refresh', 'refresh/check', 'refresh/resume']);
    expect(await currentSession(context)).toMatchObject({
      contextId: before.contextId,
      generation: before.generation + 1,
      loginAt: before.loginAt,
      exp: before.exp,
    });
    expect(openSessions(account)).toBe(1);
  });
}

for (const service of ['writer', 'api', 'replay'] as const) {
  test(`an access that ends without the ${service} waits, and resumes without a password`, async ({
    page,
    context,
  }) => {
    test.slow();
    const account = await signedInMissionary(page);
    const before = await endAccess(context);
    const renewals = countRenewals(context);
    await fault(service, 'refuse');

    await page.goto('/profile/settings');

    await expect(restoring(page)).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(page).toHaveURL(/\/profile\/settings$/);
    expect(await page.content()).not.toContain(account.username);
    await expectAccessible(page);
    // Waiting is not a loop of requests.
    await page.waitForTimeout(8_000);
    expect(renewals).toHaveLength(1);
    expect(await currentSession(context)).toMatchObject({ generation: before.generation });

    await fault(service, 'restore');
    await expect(async () => {
      if (await retry(page).isVisible()) await retry(page).click({ timeout: 6_000 });
      await expect(settingsHeading(page).first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 40_000 });
    expect(await currentSession(context)).toMatchObject({
      contextId: before.contextId,
      generation: before.generation + 1,
    });
    expect(openSessions(account)).toBe(1);
  });
}

test('when the services return, a waiting page continues by itself, once', async ({
  page,
  context,
}) => {
  test.slow();
  const account = await signedInMissionary(page);
  const before = await endAccess(context);
  const renewals = countRenewals(context);
  await fault('writer', 'refuse');
  await page.goto('/profile/settings');
  await expect(restoring(page)).toBeVisible();

  await fault('writer', 'restore');

  // Up to one long wait between two questions, and 30 seconds so that people do not come together.
  await expect(settingsHeading(page).first()).toBeVisible({ timeout: 75_000 });
  expect(renewals.filter((step) => step === 'refresh').length).toBeLessThanOrEqual(2);
  expect(await currentSession(context)).toMatchObject({
    contextId: before.contextId,
    generation: before.generation + 1,
  });
  expect(openSessions(account)).toBe(1);
});

test('the public status says what works, without cookies', async ({ request }) => {
  const status = async () => (await request.get('/api/status')).json();
  const says = (expected: object) =>
    expect.poll(status, { timeout: 15_000 }).toEqual(expect.objectContaining(expected));
  await says({ signedOperations: 'up', signIn: 'up' });
  await fault('writer', 'refuse');
  await says({ signedOperations: 'up', signIn: 'down' });
  await fault('replay', 'refuse');
  await says({ signedOperations: 'down', signIn: 'down' });
  await fault('writer', 'restore');
  await fault('replay', 'restore');
  await says({ signedOperations: 'up', signIn: 'up' });
  expect((await request.get('/api/status')).headers()['set-cookie']).toBeUndefined();
});

test('without the API, nobody is signed out by a page or a form', async ({ page, context }) => {
  test.slow();
  const account = await signedInMissionary(page);
  await page.goto('/profile/financial-settings');
  const message = page.getByLabel(/mensagem de gratidão e direcionamento/i);
  await message.fill('Escrito durante a queda');
  await fault('api', 'refuse');

  await page.getByRole('button', { name: /salvar configurações/i }).click();
  await expect(visible(page.getByRole('alert')).first()).toBeVisible();
  await expect(message).toHaveValue('Escrito durante a queda');
  expect(donationMessageOf(account)).toBe('');

  const another = await context.newPage();
  await another.goto('/profile/settings');
  await expect(another).not.toHaveURL(/\/login/);
  expect(await sessionCookies(context)).toHaveLength(2);

  await fault('api', 'restore');
  await page.getByRole('button', { name: /salvar configurações/i }).click();
  await expect(
    visible(page.getByText('Configurações financeiras salvas com sucesso!')).first()
  ).toBeVisible();
  expect(donationMessageOf(account)).toBe('Escrito durante a queda');
});

test('without connection, "Sair" waits for it and never leaves by itself', async ({
  page,
  context,
}) => {
  const account = await signedInMissionary(page);
  await openSettings(page);
  await context.setOffline(true);

  await visible(page.getByRole('button', { name: 'Abrir menu do perfil' })).click();
  const signOut = page.getByRole('button', { name: 'Sair da conta' });
  await expect(signOut).toBeDisabled();
  await expect(page.getByText('Conecte-se para sair.')).toBeVisible();
  await expectAccessible(page);

  await context.setOffline(false);
  await expect(signOut).toBeEnabled();
  await expect(page.getByText('Conecte-se para sair.')).toHaveCount(0);
  expect(openSessions(account)).toBe(1);

  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
  expect(openSessions(account)).toBe(0);
});

test('without the API, signing out still cleans this browser', async ({ page, context }) => {
  await signedInMissionary(page);
  await openSettings(page);
  await fault('api', 'refuse');

  await visible(page.getByRole('button', { name: 'Abrir menu do perfil' })).click();
  await page.getByRole('button', { name: 'Sair da conta' }).click();

  await expect(page).toHaveURL(/\/login\?reason=unconfirmed$/);
  await expect(
    visible(
      page.getByText(
        'Você saiu deste navegador. Não conseguimos confirmar o encerramento no servidor.'
      )
    )
  ).toBeVisible();
  await expectAccessible(page);
  expect(await sessionCookies(context)).toEqual([]);
});

test('without the one-time numbers, reading continues and signing in waits', async ({
  page,
  browser,
}) => {
  test.slow();
  const account = await signedInMissionary(page);
  await fault('replay', 'refuse');

  await openSettings(page);
  const visitor = await browser.newContext();
  const form = await visitor.newPage();
  await form.goto(`/user/${account.username}`);
  await expect(visible(form.getByText(`@${account.username}`)).first()).toBeVisible();

  await form.goto('/login');
  await form.waitForLoadState('networkidle');
  const email = visible(form.getByRole('textbox', { name: 'E-mail' }));
  await email.fill(account.email);
  await visible(form.getByRole('textbox', { name: 'Senha' })).fill(account.password);
  await visible(form.getByRole('button', { name: 'Entrar' })).click();
  await expect(
    visible(form.getByRole('alert')).filter({ hasText: /tente novamente em instantes/i })
  ).toBeVisible();
  await expect(email).toHaveValue(account.email);
  expect(openSessions(account)).toBe(1);

  await fault('replay', 'restore');
  await expect(async () => {
    await login(form, account.email, account.password);
  }).toPass({ timeout: 30_000 });
  await visitor.close();
});

test('without the one-time numbers, a change pauses, keeps the text and then works', async ({
  page,
}) => {
  test.slow();
  const account = await signedInMissionary(page);
  await page.goto('/profile/financial-settings');
  const message = page.getByLabel(/mensagem de gratidão e direcionamento/i);
  const save = page.getByRole('button', { name: /salvar configurações/i });
  await message.fill('Escrito durante a pausa');
  await fault('replay', 'refuse');

  await save.click();

  const paused =
    'Esta alteração está temporariamente indisponível. Nada foi alterado. Tente novamente em instantes.';
  await expect(visible(page.getByText(paused)).first()).toBeVisible();
  await expect(message).toHaveValue('Escrito durante a pausa');
  expect(donationMessageOf(account)).not.toBe('Escrito durante a pausa');

  await fault('replay', 'restore');
  await expect(async () => {
    await save.click();
    await expect(
      visible(page.getByText('Configurações financeiras salvas com sucesso!')).first()
    ).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  expect(donationMessageOf(account)).toBe('Escrito durante a pausa');
});

test('without the one-time numbers, a post pauses, keeps its text and is published once', async ({
  page,
}) => {
  test.slow();
  await signedInMissionary(page);
  await page.goto('/profile/posts');
  await page.getByRole('button', { name: 'Postar', exact: true }).click();
  const caption = page.getByRole('textbox', { name: /legenda/i });
  await expect(caption).toBeFocused();
  const text = `Escrito durante a pausa ${Date.now()}`;
  await caption.fill(text);
  await fault('replay', 'refuse');
  const publish = page.getByRole('button', { name: 'Publicar', exact: true });

  await publish.click();

  await expect(visible(page.getByText(/temporariamente indisponível/)).first()).toBeVisible();
  await expect(caption).toHaveValue(text);

  await fault('replay', 'restore');
  const published = page.getByRole('article').filter({ hasText: text });
  await expect(async () => {
    // Once it is published the form is gone: never press again without looking.
    if (await publish.isVisible()) await publish.click();
    await expect(published).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(published).toHaveCount(1);
});

test('without the session writer, "Encerrar todas" says it failed and ends nothing', async ({
  page,
  context,
}) => {
  const account = await signedInMissionary(page);
  await openSettings(page);
  await fault('writer', 'refuse');

  await visible(page.getByRole('button', { name: 'Encerrar todas as sessões' })).click();

  const section = visible(page.getByRole('region', { name: 'Sessões' }));
  await expect(section.getByRole('alert')).toContainText(/tente novamente em instantes/i);
  expect(openSessions(account)).toBe(1);
  expect(await sessionCookies(context)).toHaveLength(2);
});
