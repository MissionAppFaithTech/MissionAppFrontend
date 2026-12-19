import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { BACKEND_PORT } from './stack.mjs';

/**
 * Throwaway accounts for specs that change credentials or close the account,
 * so they never touch the seeded users other specs log in with. Created
 * straight on the real backend (`POST /accounts`, `POST /accounts/missionaries`).
 */

const API = `http://127.0.0.1:${BACKEND_PORT}/api/v1`;
export const ACCOUNT_PASSWORD = 'Conta@E2e1';

export type TestAccount = { email: string; username: string; password: string };

let sequence = 0;
function unique(prefix: string) {
  sequence += 1;
  const suffix = `${Date.now().toString(36)}${sequence}${Math.floor(Math.random() * 1e4)}`;
  return `${prefix}_${suffix}`.toLowerCase().slice(0, 32);
}

/** A phone number per account (E.164, Brazilian mobile). */
function phone() {
  return `+55219${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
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

export async function createSupporter(request: APIRequestContext): Promise<TestAccount> {
  const fields = accountFields('sup');
  const response = await request.post(`${API}/accounts`, { data: fields });
  expect(response.status(), await response.text()).toBe(201);
  return { email: fields.email, username: fields.username, password: ACCOUNT_PASSWORD };
}

export async function createMissionary(request: APIRequestContext): Promise<TestAccount> {
  const fields = accountFields('mis');
  const response = await request.post(`${API}/accounts/missionaries`, {
    data: {
      ...fields,
      birthDate: '1990-05-17',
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
      },
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return { email: fields.email, username: fields.username, password: ACCOUNT_PASSWORD };
}

/** Logs in through the real login form and waits for the profile. */
export async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.waitForLoadState('networkidle');
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email);
  await page.getByRole('textbox', { name: 'Senha' }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/profile\//);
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
