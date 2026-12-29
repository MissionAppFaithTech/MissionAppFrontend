import { expect, test } from '@playwright/test';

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
