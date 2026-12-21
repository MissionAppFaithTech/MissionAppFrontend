import { randomInt } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { sealPiiEnvelope } from '../../src/lib/crypto/piiEnvelope';
import type { BackendSecurityEnvelopeKey } from '../../src/types/backend';
import { BACKEND_PORT, E2E_DATABASE, backendEnvFile, psql } from './stack.mjs';

/**
 * Throwaway accounts for specs that change credentials or close the account,
 * so they never touch the seeded users other specs log in with. Created
 * straight on the real backend (`POST /accounts`, `POST /accounts/missionaries`).
 */

const API = `http://127.0.0.1:${BACKEND_PORT}/api/v1`;
export const ACCOUNT_PASSWORD = 'Conta@E2e1';

export type TestAccount = { email: string; username: string; password: string };

/**
 * Sign-up is rate limited per client IP. Like the BFF (backend ADR-0032), each
 * account is created with the shared secret and its own documentation-range
 * IP, so a full run never exhausts one IP's sign-up budget.
 */
function signupHeaders(): Record<string, string> {
  const secret = backendEnvFile().BFF_SHARED_SECRET ?? '';
  const ip = `2001:db8::${Array.from({ length: 4 }, () => randomInt(0x10000).toString(16)).join(':')}`;
  return secret ? { 'x-missionapp-bff-secret': secret, 'x-missionapp-client-ip': ip } : {};
}

let sequence = 0;
function unique(prefix: string) {
  sequence += 1;
  const suffix = `${Date.now().toString(36)}${sequence}${randomInt(1e4)}`;
  return `${prefix}_${suffix}`.toLowerCase().slice(0, 32);
}

/** A phone number per account (E.164, Brazilian mobile). */
function phone() {
  return `+55219${String(randomInt(1e8)).padStart(8, '0')}`;
}

function accountFields(prefix: string): TestAccount & Record<string, string> {
  const username = unique(prefix);
  return {
    fullName: `E2E ${prefix}`,
    username,
    phoneNumber: phone(),
    gender: 'FEMALE',
    email: `${username}@missionapp.test`,
    password: ACCOUNT_PASSWORD,
    passwordConfirmation: ACCOUNT_PASSWORD,
  };
}

let cachedEnvelopeKey: BackendSecurityEnvelopeKey | null = null;

async function getBackendEnvelopeKey(
  request: APIRequestContext
): Promise<BackendSecurityEnvelopeKey> {
  if (cachedEnvelopeKey) return cachedEnvelopeKey;
  const res = await request.get(`${API}/security/envelope-key`);
  expect(res.ok(), await res.text()).toBe(true);
  const body = (await res.json()) as { data: { envelopeKey: BackendSecurityEnvelopeKey } };
  cachedEnvelopeKey = body.data.envelopeKey;
  return cachedEnvelopeKey;
}

export async function createSupporter(request: APIRequestContext): Promise<TestAccount> {
  const fields = accountFields('sup');
  const envelopeKey = await getBackendEnvelopeKey(request);
  const encryptedEnvelope = await sealPiiEnvelope(
    envelopeKey,
    'account.signup',
    {
      email: fields.email,
      phoneNumber: fields.phoneNumber,
      password: fields.password,
      passwordConfirmation: fields.passwordConfirmation,
    },
    [],
    { requirePins: false }
  );
  const response = await request.post(`${API}/accounts`, {
    data: {
      fullName: fields.fullName,
      username: fields.username,
      gender: fields.gender,
      encryptedEnvelope,
    },
    headers: signupHeaders(),
  });
  expect(response.ok(), await response.text()).toBe(true);
  return { email: fields.email, username: fields.username, password: ACCOUNT_PASSWORD };
}

export async function createMissionary(request: APIRequestContext): Promise<TestAccount> {
  const fields = accountFields('mis');
  const envelopeKey = await getBackendEnvelopeKey(request);
  const encryptedEnvelope = await sealPiiEnvelope(
    envelopeKey,
    'account.missionary_signup',
    {
      email: fields.email,
      phoneNumber: fields.phoneNumber,
      password: fields.password,
      passwordConfirmation: fields.passwordConfirmation,
      birthDate: '1990-05-17',
    },
    [],
    { requirePins: false }
  );
  const response = await request.post(`${API}/accounts/missionaries`, {
    headers: signupHeaders(),
    data: {
      fullName: fields.fullName,
      username: fields.username,
      gender: fields.gender,
      encryptedEnvelope,
      missionaryAgency: {
        name: `Agência ${fields.username}`,
        phoneNumber: phone(),
        country: 'Brasil',
        state: 'RJ',
        city: 'Niterói',
      },
      faithCommunity: {
        name: `Igreja ${fields.username}`,
        phoneNumber: phone(),
        country: 'Brasil',
        state: 'RJ',
        city: 'Niterói',
        pastorName: 'Pr. Original',
        pastorPhone: phone(),
      },
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return { email: fields.email, username: fields.username, password: ACCOUNT_PASSWORD };
}

/**
 * There is no approval endpoint yet: approve the new missionary in the suite's
 * own database, so its public profile is served like a reviewed account's.
 */
export function approveMissionary(username: string) {
  if (!/^[a-z0-9_]+$/.test(username)) throw new Error(`Unexpected username: ${username}`);
  psql(
    `UPDATE users SET membership_status = 'ACTIVE' WHERE username = '${username}';
     UPDATE missionaries SET status = 'APPROVED'
       WHERE user_id = (SELECT id FROM users WHERE username = '${username}')`,
    E2E_DATABASE
  );
}

/** Logs in through the real login form and waits for the profile. */
export async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/profile\//, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
}

/** Submits the login form and returns the alert the page shows instead of logging in. */
export async function loginRefused(page: Page, email: string, password: string) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/login/);
  const alert = page.getByRole('alert').filter({ hasNotText: /^$/ }).first();
  await expect(alert).toBeVisible();
  return alert;
}
