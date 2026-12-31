import { randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';
import { expect, test } from '../e2e-real/support/test';

/**
 * From the browser to the database and back: nginx, certificates on both sides, the key service,
 * the storage's own address, the workers and the e-mails (backend ADR-0054).
 */

const PASSWORD = 'Ensaio@Local1';
const NEW_PASSWORD = 'Ensaio@Local2';
const MAILBOX = process.env.STACK_MAILBOX_URL ?? 'http://localhost:8025';
const BACKEND = process.env.MISSIONAPP_BACKEND_DIR ?? '../MissionAppBackend';
// 1×1 PNG: a real image for the worker to open.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

const visible = <T extends { filter: (o: { visible: boolean }) => T }>(locator: T) =>
  locator.filter({ visible: true });
const field = (page: Page, name: RegExp) => visible(page.getByRole('textbox', { name }));
const button = (page: Page, name: string) => visible(page.getByRole('button', { name }));
const profileMenu = (page: Page) => button(page, 'Abrir menu do perfil');

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await field(page, /e-mail/i).fill(email);
  await field(page, /^senha/i).fill(password);
  await button(page, 'Entrar').click();
}

/** The link of the recovery message, from the mailbox of the rehearsal. */
async function linkSentTo(request: APIRequestContext, email: string): Promise<string> {
  let id: string | undefined;
  await expect
    .poll(
      async () => {
        const params = { query: `to:"${email}" subject:"Redefinição de senha"` };
        const found = await request.get(`${MAILBOX}/api/v1/search`, { params });
        id = ((await found.json()) as { messages: { ID: string }[] }).messages[0]?.ID;
        return id;
      },
      { timeout: 20_000 }
    )
    .toBeTruthy();
  const message = (await (await request.get(`${MAILBOX}/api/v1/message/${id}`)).json()) as {
    HTML: string;
  };
  const link = /href="([^"]*\/reset-password\?token=[^"]+)"/.exec(message.HTML)?.[1];
  expect(link, 'the message has the link').toBeDefined();
  return link!.replaceAll('&amp;', '&');
}

test('someone signs up, adds a photo, recovers the password and signs in with the new one', async ({
  page,
  request,
  baseURL,
}) => {
  const username = `ensaio_${Date.now().toString(36)}${randomInt(1000, 9999)}`;
  const email = `${username}@missionapp.test`;

  // Its script rules are the longest headers of the site: a proxy may refuse them.
  const home = await page.goto('/');
  expect(home?.status()).toBe(200);
  await page.goto('/register/supporters');
  await field(page, /nome completo/i).fill('Pessoa do Ensaio');
  await field(page, /^e-mail/i).fill(email);
  await field(page, /confirmar e-mail/i).fill(email);
  await field(page, /data de nascimento/i).fill('10051990');
  await visible(page.getByRole('radio', { name: 'Feminino' })).check();
  await field(page, /telefone/i).fill(`219${randomInt(10_000_000, 99_999_999)}`);
  await button(page, 'Continuar').click();
  await field(page, /nome de usuário/i).fill(username);
  await visible(page.getByLabel(/^senha/i)).fill(PASSWORD);
  await visible(page.getByLabel(/confirmar senha/i)).fill(PASSWORD);
  await button(page, 'Finalizar cadastro').click();
  await expect(visible(page.getByRole('heading', { level: 2 }))).toHaveText('Cadastro realizado!');
  await page.getByRole('link', { name: 'Ir para meu perfil' }).click();
  await expect(profileMenu(page)).toBeVisible();

  await page.goto('/profile/supporter/edit-profile');
  await visible(page.getByLabel('Adicionar foto de perfil'))
    .locator('input[type="file"]')
    .setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Usar esta foto', exact: true }).click();
  const photo = visible(page.getByRole('img', { name: /^Foto de perfil de / }));
  await expect(photo).toHaveAttribute('src', /^https:\/\/media\..*\.webp$/, { timeout: 30_000 });
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);

  await page.goto('/forgot-password');
  await field(page, /e-mail/i).fill(email);
  await visible(page.getByRole('button', { name: /enviar link/i })).click();
  const link = await linkSentTo(request, email);
  expect(new URL(link).origin).toBe(baseURL);
  await page.goto(link);
  await visible(page.getByLabel(/^nova senha/i)).fill(NEW_PASSWORD);
  await visible(page.getByLabel(/^confirmar nova senha/i)).fill(NEW_PASSWORD);
  await button(page, 'Salvar nova senha').click();
  await expect(page.getByRole('heading', { name: 'Senha alterada com sucesso!' })).toBeVisible();

  await signIn(page, email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/profile\/supporter/);
  await expect(profileMenu(page)).toBeVisible();
});

test('the administrator created at the first start opens the approvals', async ({ page }) => {
  const secrets = path.join(BACKEND, 'infra', 'stack', '.local', 'secrets.json');
  const { adminPassword } = JSON.parse(readFileSync(secrets, 'utf8')) as { adminPassword: string };

  await signIn(page, 'admin@missionapp.test', adminPassword);
  await expect(page).toHaveURL(/\/admin/);
  await expect(visible(page.getByRole('heading', { level: 1 }))).toBeVisible();
});
