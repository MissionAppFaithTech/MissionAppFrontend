import { randomBytes, randomInt } from 'node:crypto';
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

/** Digest of a browser's proof or key (backend ADR-0050); the API only compares them. */
const randomDigest = () => randomBytes(32).toString('base64url');

/** What the site tells the API about a browser whose signature it verified. */
function signedBrowser() {
  const key = randomDigest();
  const headers = {
    'x-missionapp-browser-binding': randomDigest(),
    'x-missionapp-browser-key': key,
  };
  return { key, headers };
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
  const browser = signedBrowser();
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
    { requirePins: false, boundTo: browser.key }
  );
  const response = await request.post(`${API}/accounts`, {
    data: {
      fullName: fields.fullName,
      username: fields.username,
      gender: fields.gender,
      encryptedEnvelope,
    },
    headers: { ...signupHeaders(), ...browser.headers },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return { email: fields.email, username: fields.username, password: ACCOUNT_PASSWORD };
}

/** A missionary as the sign-up leaves it: waiting for approval, unable to sign in. */
export async function createPendingMissionary(
  request: APIRequestContext
): Promise<TestAccount & { missionaryId: string }> {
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
  const body = (await response.json()) as { data: { missionary: { id: string } } };
  return {
    email: fields.email,
    username: fields.username,
    password: ACCOUNT_PASSWORD,
    missionaryId: body.data.missionary.id,
  };
}

/** The backend's seeded administrator (`UserSeeder`). */
export const ADMIN = {
  email: 'admin@missionapp.test',
  password: backendEnvFile().SEED_USER_PASSWORD || 'password123',
};

/** An administrator of the test's own, promoted straight in the database. */
export async function createAdmin(request: APIRequestContext): Promise<TestAccount> {
  const admin = await createSupporter(request);
  psql(`UPDATE users SET role = 'ADMIN' WHERE username = '${admin.username}'`, E2E_DATABASE);
  return admin;
}

type SignedInAdmin = { headers: Record<string, string>; contextId: string; password: string };

async function signInAdmin(request: APIRequestContext): Promise<SignedInAdmin> {
  const browser = signedBrowser();
  const admin = await createAdmin(request);
  const encryptedEnvelope = await sealPiiEnvelope(
    await getBackendEnvelopeKey(request),
    'auth.login',
    { login: admin.email, password: admin.password },
    [],
    { requirePins: false, boundTo: browser.key }
  );
  const response = await request.post(`${API}/auth/login`, {
    headers: { ...signupHeaders(), ...browser.headers },
    data: { encryptedEnvelope },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { data } = (await response.json()) as {
    data: { accessToken: string; session: { contextId: string } };
  };
  const { contextId } = data.session;
  const headers = {
    ...signupHeaders(),
    authorization: `Bearer ${data.accessToken}`,
    ...browser.headers,
    'x-missionapp-context': contextId,
  };
  return { headers, contextId, password: admin.password };
}

/** The API takes 20 passwords per session in 15 minutes; another administrator comes before. */
const APPROVALS_PER_ADMIN = 15;
let workerAdmin: { signedIn: Promise<SignedInAdmin>; left: number } | null = null;

/**
 * An administrator of this worker's own: with a shared one, the workers together would run
 * into the limits per account.
 */
function administrator(request: APIRequestContext): Promise<SignedInAdmin> {
  if (!workerAdmin?.left) {
    workerAdmin = { signedIn: signInAdmin(request), left: APPROVALS_PER_ADMIN };
  }
  workerAdmin.left -= 1;
  return workerAdmin.signedIn;
}

/** What anyone may read of a supporter, straight from the API: the site has no page for it. */
export async function publicSupporter(request: APIRequestContext, username: string) {
  const response = await request.get(`${API}/public/supporters/${username}`, {
    headers: signupHeaders(),
  });
  expect(response.ok(), await response.text()).toBe(true);
  return ((await response.json()) as { data: { supporter: Record<string, unknown> } }).data
    .supporter;
}

/** Approves through the real endpoint, with the administrator's password, as the site does. */
export async function approveMissionary(request: APIRequestContext, missionaryId: string) {
  const { headers, contextId, password } = await administrator(request);
  const encryptedEnvelope = await sealPiiEnvelope(
    await getBackendEnvelopeKey(request),
    'admin.missionary_approval',
    { missionaryId, currentPassword: password },
    [],
    { requirePins: false, boundTo: contextId }
  );
  const response = await request.post(`${API}/admin/missionaries/${missionaryId}/approve`, {
    headers,
    data: { encryptedEnvelope },
  });
  expect(response.status(), await response.text()).toBe(204);
}

/** A missionary already approved: signs in and has a public profile. */
export async function createMissionary(request: APIRequestContext): Promise<TestAccount> {
  const { missionaryId, ...account } = await createPendingMissionary(request);
  await approveMissionary(request, missionaryId);
  return account;
}

/** Logs in through the real login form and waits for the profile. */
export async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/(profile\/|admin)/, { timeout: 15_000 });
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
