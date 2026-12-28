import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/**
 * No WCAG 2.2 AA violation in the page, or in the part `within` selects. It waits for
 * the title and for fades to end first: in the middle of one, axe measures blended colors.
 */
export async function expectNoViolations(page: Page, within?: string) {
  await expect(page).toHaveTitle(/\S/);
  await page.waitForFunction(() =>
    document.getAnimations().every(({ playState, effect }) => {
      return playState !== 'running' || effect?.getTiming().iterations === Infinity;
    })
  );
  const axe = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'wcag22aa',
  ]);
  if (within) axe.include(within);
  expect((await axe.analyze()).violations).toEqual([]);
}
