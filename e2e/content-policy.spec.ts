import { expect, test } from '@playwright/test';
import { ROUTES } from './support/routes';
import { mockSession } from './support/session';

type Violation = { rule: string; blocked: string; sample: string };

test.describe('Script and content rules (ADR-0011)', () => {
  for (const route of ROUTES) {
    test(`${route.name} (${route.path}) opens with nothing blocked`, async ({ page }) => {
      if (route.session) await mockSession(page, route.session);
      await page.addInitScript(() => {
        const found: Violation[] = [];
        Object.assign(window, { policyViolations: found });
        document.addEventListener('securitypolicyviolation', (event) =>
          found.push({
            rule: event.effectiveDirective,
            blocked: event.blockedURI,
            sample: event.sample,
          })
        );
      });
      await page.goto(route.path, { waitUntil: 'networkidle' });
      const violations = await page.evaluate(
        () => (window as unknown as { policyViolations: Violation[] }).policyViolations
      );
      expect(violations).toEqual([]);
    });
  }
});
