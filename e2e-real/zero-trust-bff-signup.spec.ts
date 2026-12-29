import { randomInt } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { E2E_DATABASE, psqlQuery } from './support/stack.mjs';
import { createMissionary, login } from './support/accounts';

const visible = <T extends { filter: (o: { visible: boolean }) => T }>(locator: T) =>
  locator.filter({ visible: true });

const field = (page: Page, name: RegExp) => visible(page.getByRole('textbox', { name }));

/**
 * End-to-end Zero-Trust BFF proof against the real AdonisJS backend + Postgres:
 * - Browser seals confidential PII (email, phone, password) into JWE before calling Next.js Server Actions
 * - sessionStorage never persists confidential PII or credentials
 * - Postgres stores email, phone_number and birth_date encrypted via KMS (`kms:v1:...`)
 * - Login through BFF never sends plaintext credentials
 */
test.describe('Zero-Trust BFF — cadastro, login e persistência KMS (backend real)', () => {
  test('supporter signup and login never send plaintext PII to the Next.js BFF and persist KMS ciphertext in Postgres', async ({
    page,
  }) => {
    const suffix = `${Date.now().toString(36)}${randomInt(1000, 9999)}`;
    const username = `zt_sup_${suffix}`.slice(0, 28);
    const email = `${username}@privado.test`;
    const phoneDigits = `219${String(randomInt(10000000, 99999999))}`;
    const password = `ZeroTrust@${randomInt(1000, 9999)}`;

    const outboundPayloads: string[] = [];
    page.on('request', (req) => {
      const body = req.postData();
      if (body) outboundPayloads.push(body);
    });

    // 1. Complete Step 1 of supporter signup
    await page.goto('/register/supporters');
    await field(page, /nome completo/i).fill('Apoiador Zero Trust');
    await field(page, /^e-mail/i).fill(email);
    await field(page, /confirmar e-mail/i).fill(email);
    await field(page, /data de nascimento/i).fill('15081992');
    await visible(page.getByRole('radio', { name: 'Masculino' })).check();
    await field(page, /telefone/i).fill(phoneDigits);
    await visible(page.getByRole('button', { name: 'Continuar' })).click();

    await expect(visible(page.getByRole('heading', { level: 2 }))).toContainText('Dados de acesso');

    // Verify sessionStorage stripped confidential PII (ADR-0046)
    const rawSessionStorage = await page.evaluate(
      () => window.sessionStorage.getItem('missionapp_supporter_register_v1') ?? ''
    );
    expect(rawSessionStorage).toContain('Apoiador Zero Trust');
    expect(rawSessionStorage).not.toContain(email);
    expect(rawSessionStorage).not.toContain(phoneDigits);
    expect(rawSessionStorage).not.toContain('15/08/1992');

    // 2. Complete Step 2 -> browser seals into JWE -> Next.js BFF -> real AdonisJS backend
    await field(page, /nome de usuário/i).fill(username);
    await visible(page.getByLabel(/^senha/i)).fill(password);
    await visible(page.getByLabel(/confirmar senha/i)).fill(password);
    await visible(page.getByRole('button', { name: 'Finalizar cadastro' })).click();

    await expect(visible(page.getByRole('heading', { level: 2 }))).toContainText(
      /Cadastro realizado/i
    );

    // 3. Assert NO outbound request to the Next.js BFF carried plaintext PII
    expect(outboundPayloads.length).toBeGreaterThan(0);
    expect(outboundPayloads.some((body) => body.includes('encryptedEnvelope'))).toBe(true);
    for (const body of outboundPayloads) {
      expect(body).not.toContain(email);
      expect(body).not.toContain(phoneDigits);
      expect(body).not.toContain(password);
    }

    // 4. Verify Postgres stores email and phone_number encrypted via KMS
    const dbRow = psqlQuery(
      `SELECT email || '|' || phone_number FROM users WHERE username = '${username}'`,
      E2E_DATABASE
    );
    const [storedEmail, storedPhone] = dbRow.split('|');
    expect(storedEmail).toMatch(/^kms:v1:/);
    expect(storedPhone).toMatch(/^kms:v1:/);
    expect(storedEmail).not.toContain(email);
    expect(storedPhone).not.toContain(phoneDigits);

    // 5. Clear session and log in through /login -> still zero plaintext credentials on wire
    await page.context().clearCookies();
    outboundPayloads.length = 0;

    await login(page, email, password);

    expect(outboundPayloads.some((body) => body.includes('encryptedEnvelope'))).toBe(true);
    for (const body of outboundPayloads) {
      expect(body).not.toContain(email);
      expect(body).not.toContain(password);
    }
  });

  test('missionary birth_date is encrypted via KMS in Postgres and never exposed in SSR HTML', async ({
    page,
    request,
  }) => {
    const account = await createMissionary(request);

    const storedBirthDate = psqlQuery(
      `SELECT birth_date FROM users WHERE username = '${account.username}'`,
      E2E_DATABASE
    );
    expect(storedBirthDate).toMatch(/^kms:v1:/);
    expect(storedBirthDate).not.toContain('1990-05-17');

    // SSR response for /profile/settings must never leak private email or birthDate in HTML
    await login(page, account.email, account.password);
    const ssrRes = await page.request.get('/profile/settings');
    expect(ssrRes.ok()).toBe(true);
    const ssrHtml = await ssrRes.text();
    expect(ssrHtml).not.toContain(account.email);
    expect(ssrHtml).not.toContain('1990-05-17');
  });
});
