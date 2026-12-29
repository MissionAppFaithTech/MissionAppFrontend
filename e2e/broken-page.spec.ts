import { expect, test } from '@playwright/test';

test('a page that breaks says so in our words, within the content rules', async ({ page }) => {
  const blocked: string[] = [];
  await page.exposeFunction('reportBlocked', (rule: string) => void blocked.push(rule));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) =>
      (window as unknown as { reportBlocked: (rule: string) => void }).reportBlocked(
        event.effectiveDirective
      )
    );
    // Something every page needs fails, in a way no part of the page expects.
    window.matchMedia = () => {
      throw new Error('broken on purpose');
    };
  });
  await page.goto('/explore');

  await expect(
    page.getByRole('heading', { level: 1, name: 'Não foi possível carregar a página' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir para o início' })).toHaveAttribute('href', '/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  expect(blocked).toEqual([]);
});
