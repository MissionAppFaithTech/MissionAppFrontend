import { expect, test } from '@playwright/test';

/**
 * The colors come from CSS, through the class that a small inline script sets before the
 * page is drawn. So they are right even while, or if, the site's own code never loads.
 */
for (const [scheme, city, photo] of [
  ['light', 'rgb(13, 43, 92)', '0.3'],
  ['dark', 'rgb(255, 255, 255)', '0.6'],
] as const) {
  test(`a page that opens in ${scheme} mode has its colors before any code of the site runs`, async ({
    page,
    isMobile,
  }) => {
    await page.addInitScript(`localStorage.setItem('theme', '${scheme}')`);
    await page.route('**/_next/static/**/*.js', (route) => route.abort());

    await page.goto('/user/samuel_missionary');
    await expect(page.getByText('Juazeiro - BA - Brasil').first()).toHaveCSS('color', city);

    await page.goto('/');
    const hero = page.locator(
      '#inicio img[src*="background.png"], #inicio img[srcset*="background.png"]'
    );
    await expect(hero).toHaveCSS('opacity', photo);
    if (isMobile) await expect(hero).toBeVisible();
  });
}
