import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { createMissionary, login, type TestAccount } from './accounts';
import { E2E_DATABASE, psqlQuery } from './stack.mjs';

export const visible = <T extends { filter: (o: { visible: boolean }) => T }>(locator: T) =>
  locator.filter({ visible: true });

export const query = (sql: string) => psqlQuery(sql, E2E_DATABASE);
export const donationMessageOf = ({ username }: TestAccount) =>
  query(`SELECT m.donation_message FROM missionaries m JOIN users u ON u.id = m.user_id
         WHERE u.username = '${username}'`);
export const openSessions = ({ username }: TestAccount) =>
  Number(
    query(`SELECT count(*) FROM auth_sessions s JOIN users u ON u.id = s.user_id
           WHERE u.username = '${username}' AND s.revoked_at IS NULL`)
  );

export const settingsHeading = (page: Page) =>
  visible(page.getByRole('heading', { name: 'Configurações de Conta' }));
export async function openSettings(page: Page) {
  await page.goto('/profile/settings');
  await expect(settingsHeading(page).first()).toBeVisible();
}

export async function expectAccessible(page: Page) {
  await expect(page).toHaveTitle(/\S/);
  await page.waitForFunction(() =>
    document.getAnimations().every(({ playState, effect }) => {
      return playState !== 'running' || effect?.getTiming().iterations === Infinity;
    })
  );
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(axe.violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function signedInMissionary(page: Page) {
  const account = await createMissionary(page.request);
  await login(page, account.email, account.password);
  return account;
}
