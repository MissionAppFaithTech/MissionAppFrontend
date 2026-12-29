import type { Page } from '@playwright/test';

/** Stops transitions and animations, without a `<style>` tag, which the pages refuse (ADR-0011). */
export async function stopMotion(page: Page) {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      '*, *::before, *::after { transition: none !important; animation: none !important; }'
    );
    document.adoptedStyleSheets.push(sheet);
  });
}
