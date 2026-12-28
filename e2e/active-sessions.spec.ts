import { expect, test } from '@playwright/test';
import { mockMissionarySession } from './support/session';

/** Sessions section (ADR-0010): no list, only the button that ends every session. */
test('ends every session from a 360 px phone and returns to login', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await mockMissionarySession(page, page.context(), `e2e-sessions-${testInfo.project.name}`);
  await page.goto('/profile/settings');

  const section = page.getByRole('region', { name: 'Sessões' }).filter({ visible: true });
  await expect(section.getByRole('listitem')).toHaveCount(0);
  const button = section.getByRole('button', { name: 'Encerrar todas as sessões' });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await button.click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Todas as sessões foram encerradas. Entre novamente.')).toBeVisible();
});
