import { expect, test } from '@playwright/test';
import { mockMissionarySession } from './support/session';

test('the invitation of a public profile comes with the page and never pushes the tabs', async ({
  page,
}) => {
  const { promise: arrived, resolve: release } = Promise.withResolvers<void>();
  await page.route(/_next\/static\/.*\.js/, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto('/user/samuel_missionary', { waitUntil: 'commit' });

  const invitation = page.getByRole('heading', { name: 'Crie sua conta para acompanhar' });
  await expect(invitation).toBeVisible();
  const tab = page.getByRole('tab', { name: /projetos/i }).filter({ visible: true });
  const before = (await tab.boundingBox())!.y;

  release();
  await page.waitForLoadState('networkidle');
  await expect(invitation).toBeVisible();
  expect(Math.abs((await tab.boundingBox())!.y - before)).toBeLessThan(2);
});

test('the settings never jump, nor claim an error, while the e-mail of the account arrives', async ({
  page,
}, testInfo) => {
  await mockMissionarySession(page, page.context(), `e2e-still-${testInfo.project.name}`);
  const { promise: arrived, resolve: release } = Promise.withResolvers<void>();
  await page.route('**/api/account/profile/sensitive', async (route) => {
    await arrived;
    await route.continue();
  });
  const asked = page.waitForRequest('**/api/account/profile/sensitive');
  await page.goto('/profile/settings');
  await asked;

  const endAll = page
    .getByRole('button', { name: 'Encerrar todas as sessões' })
    .filter({ visible: true });
  // From the top of the page: some browsers scroll to hide the jump, Safari does not.
  const position = () =>
    endAll.evaluate((button) => button.getBoundingClientRect().top + window.scrollY);
  await expect(page.getByText(/Não foi possível carregar/)).toHaveCount(0);
  const before = await position();

  release();
  const emails = page.getByRole('strong').filter({ hasText: '@', visible: true });
  await expect(emails).toHaveCount(2);
  expect(Math.abs((await position()) - before)).toBeLessThan(2);
});
