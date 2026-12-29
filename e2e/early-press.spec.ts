import { expect, test } from '@playwright/test';
import { mockSession } from './support/session';

test('a menu pressed before the page finishes loading opens as soon as it can', async ({
  page,
}) => {
  await mockSession(page, 'MISSIONARY');
  const { promise: arrived, resolve: release } = Promise.withResolvers<void>();
  await page.route(/_next\/static\/.*\.js/, async (route) => {
    await arrived;
    await route.continue();
  });
  await page.goto('/profile/about', { waitUntil: 'commit' });

  await page.getByRole('button', { name: 'Abrir menu do perfil' }).click();
  await expect(page.getByRole('button', { name: 'Sair da conta' })).toHaveCount(0);
  release();
  await expect(page.getByRole('button', { name: 'Sair da conta' })).toBeVisible();
});
