import { test, expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockMissionarySession, mockSession, type E2eSessionRole } from './support/session';

/**
 * next-themes is configured `defaultTheme="light"` with `attribute="class"`, so it
 * ignores the OS preference by default — `emulateMedia` would not switch the app.
 * Seeding its storage key before navigation is what actually selects the scheme.
 */
const COLOR_SCHEMES = ['light', 'dark'] as const;
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectNoViolations(page: Page, label: string, include?: string) {
  let builder = new AxeBuilder({ page }).exclude('iframe').withTags(WCAG_TAGS);
  if (include) builder = builder.include(include);
  const results = await builder.analyze();
  report(results.violations, label);
  expect(results.violations).toEqual([]);
}

type AxeViolations = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'];

function report(violations: AxeViolations, label: string) {
  if (violations.length === 0) return;
  console.error(
    `[A11Y VIOLATIONS] ${label}:\n`,
    JSON.stringify(
      violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({ target: n.target, html: n.html, summary: n.failureSummary })),
      })),
      null,
      2
    )
  );
}

/**
 * Opens a dialog, retrying the click until it actually opens.
 *
 * The trigger is present in the server-rendered HTML before React attaches its
 * handler, so a single click can land on a not-yet-hydrated control and be lost.
 */
async function openDialog(page: Page, trigger: Locator) {
  await trigger.waitFor({ state: 'visible' });
  const dialog = page.getByRole('dialog');
  await expect(async () => {
    await trigger.click();
    await expect(dialog).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20000 });
}

/**
 * Freezes CSS transitions and animations so contrast is measured at rest.
 *
 * Mid-flight, `getComputedStyle` returns interpolated colors — a scan that lands
 * during a dialog's entrance reported 4.44:1 on a control that sits at 5.18:1 once
 * settled. Waiting on `getAnimations()` is not enough on its own, because it can
 * resolve in the gap before the transition starts.
 */
async function settleForScan(page: Page) {
  // Streamed Suspense content (ADR-0005) waits in hidden `S:` segments until React
  // reveals it in place of the `B:` fallback; scan only the final page.
  await page.waitForLoadState('load');
  await page.waitForFunction(
    () => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]')
  );
  await page.addStyleTag({
    content: `*, *::before, *::after {
      transition: none !important;
      animation: none !important;
    }`,
  });
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running')
  );
}

type ScanRoute = {
  name: string;
  path: string;
  /** Who is signed in; `null` scans the page as a visitor. */
  session: E2eSessionRole | null;
};

/** Every route of the app, each with the role that can open it (see `src/lib/auth/rbac.ts`). */
const ROUTES: ScanRoute[] = [
  { name: 'Landing Page', path: '/', session: null },
  {
    name: 'Bring the Mission App to your church',
    path: '/bring-mission-app-to-your-church',
    session: null,
  },
  { name: 'Church Guide (Para Igrejas)', path: '/missionary-council', session: null },
  { name: 'Explore', path: '/explore', session: null },
  {
    name: 'Campaign page',
    path: '/campaign/campanha-educacao-esperanca',
    session: null,
  },
  { name: 'Public missionary profile (visitor)', path: '/user/samuel_missionary', session: null },
  {
    name: 'Public missionary profile (supporter)',
    path: '/user/samuel_missionary',
    session: 'SUPPORTER',
  },
  { name: 'Login Page', path: '/login', session: null },
  { name: 'Forgot Password Page', path: '/forgot-password', session: null },
  { name: 'Reset Password Page', path: '/reset-password?token=e2e-reset-token', session: null },
  { name: 'Role Selection Page', path: '/select-role', session: null },
  { name: 'Supporters Registration Page', path: '/register/supporters', session: null },
  { name: 'Missionaries Registration Page', path: '/register/missionaries', session: null },
  { name: 'Missionary Profile (Sobre)', path: '/profile/about', session: 'MISSIONARY' },
  {
    name: 'Missionary Profile (Edit header)',
    path: '/profile/edit-profile',
    session: 'MISSIONARY',
  },
  {
    name: 'Missionary Profile (Edit Sobre)',
    path: '/profile/about/edit',
    session: 'MISSIONARY',
  },
  { name: 'Missionary Profile (Postagens)', path: '/profile/posts', session: 'MISSIONARY' },
  { name: 'Missionary Profile (Campanha)', path: '/profile/campaign', session: 'MISSIONARY' },
  {
    name: 'Missionary Profile (Projetos de Impacto)',
    path: '/profile/impact-projects',
    session: 'MISSIONARY',
  },
  {
    name: 'Missionary Profile (Projeto de Impacto - criar/editar)',
    path: '/profile/impact-projects/edit',
    session: 'MISSIONARY',
  },
  {
    name: 'Missionary Profile (Financial Settings)',
    path: '/profile/financial-settings',
    session: 'MISSIONARY',
  },
  { name: 'Account Settings (missionary)', path: '/profile/settings', session: 'MISSIONARY' },
  {
    name: 'Supporter Profile (Following)',
    path: '/profile/supporter/missionaries',
    session: 'SUPPORTER',
  },
  {
    name: 'Supporter Profile (Saved Posts)',
    path: '/profile/supporter/saved-posts',
    session: 'SUPPORTER',
  },
  {
    name: 'Supporter Profile (Edit profile)',
    path: '/profile/supporter/edit-profile',
    session: 'SUPPORTER',
  },
  {
    name: 'Supporter Profile (Account settings)',
    path: '/profile/supporter/settings',
    session: 'SUPPORTER',
  },
  { name: 'Admin (registrations)', path: '/admin', session: 'ADMIN' },
  { name: 'Admin (registration review)', path: '/admin/missionaries/1', session: 'ADMIN' },
];

/**
 * Opens a route in a color scheme and waits until it is ready to scan. Fails when
 * the proxy redirected, so a scan never passes on a page other than the one named.
 */
async function openForScan(page: Page, route: ScanRoute, scheme: (typeof COLOR_SCHEMES)[number]) {
  if (route.session) await mockSession(page, route.session);
  await page.route('**/api/impact-projects?*', (request) =>
    request.fulfill({ json: { data: [], meta: { nextCursor: null, hasMore: false } } })
  );
  await page.addInitScript(`localStorage.setItem('theme', '${scheme}')`);
  await page.goto(route.path, { waitUntil: 'domcontentloaded' });
  expect(new URL(page.url()).pathname).toBe(route.path.split('?')[0]);
  // next-themes applies `.dark` from storage; wait so axe does not scan the wrong scheme.
  await page.waitForFunction(
    (expected) => {
      const isDark = document.documentElement.classList.contains('dark');
      return expected === 'dark' ? isDark : !isDark;
    },
    scheme,
    { timeout: 10000 }
  );
  await settleForScan(page);
}

test.describe('Automated Accessibility (a11y) Verification - WCAG 2.2 AA', () => {
  for (const scheme of COLOR_SCHEMES) {
    for (const route of ROUTES) {
      test(`route ${route.name} (${route.path}) satisfies WCAG 2.2 AA accessibility standards in ${scheme} mode`, async ({
        page,
      }) => {
        await openForScan(page, route, scheme);
        await expectNoViolations(page, `${route.name} (${route.path}) [${scheme}]`);
      });
    }
  }
});

/**
 * AAA and best-practice pass (WCAG 2.2 AAA where feasible, decided by the product
 * owner). It gates every AAA/best-practice rule except the ones listed here, which
 * the product cannot meet without changing what it is:
 *
 * - `color-contrast-enhanced` (1.4.6, 7:1): the brand buttons and accents designed by
 *   Allana (orange `mission` fills, navy/light-blue CTAs, role chips) sit between
 *   4.5:1 and 7:1. They keep AA (4.5:1); body text was raised to 7:1 in the theme
 *   where it did not touch those colors. Users who need more turn on "Alto contraste"
 *   in the accessibility preferences, which the high-contrast tests below scan.
 */
const AAA_TAGS = ['wcag2aaa', 'best-practice'];
const AAA_KNOWN_EXCEPTIONS = ['color-contrast-enhanced'];

test.describe('Accessibility AAA and best practices', () => {
  for (const scheme of COLOR_SCHEMES) {
    for (const route of ROUTES) {
      test(`route ${route.name} (${route.path}) passes the AAA and best-practice rules in ${scheme} mode`, async ({
        page,
      }) => {
        await openForScan(page, route, scheme);
        const results = await new AxeBuilder({ page })
          .exclude('iframe')
          .withTags(AAA_TAGS)
          .disableRules(AAA_KNOWN_EXCEPTIONS)
          .analyze();
        report(results.violations, `[AAA] ${route.name} (${route.path}) [${scheme}]`);
        expect(results.violations).toEqual([]);
      });
    }
  }
});

test.describe('Dialogs and preferences - WCAG 2.2 AA', () => {
  // Owner pages need a session since src/proxy.ts; the BFF is mocked with fixtures.
  test.beforeEach(async ({ page }) => {
    await mockMissionarySession(page);
  });

  test('DonationModal open dialog satisfies WCAG 2.2 AA accessibility standards', async ({
    page,
  }) => {
    await page.goto('/user/samuel_missionary', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    await openDialog(
      page,
      page
        .getByRole('button', { name: /^Ofertar$/ })
        .filter({ visible: true })
        .first()
    );
    await settleForScan(page);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    if (accessibilityScanResults.violations.length > 0) {
      console.error(
        '[A11Y VIOLATIONS] DonationModal:\n',
        JSON.stringify(accessibilityScanResults.violations, null, 2)
      );
    }

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test('ContactModal open dialog satisfies WCAG 2.2 AA accessibility standards', async ({
    page,
  }) => {
    await page.goto('/profile/about', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(300);

    await openDialog(page, page.getByRole('button', { name: /contato/i }));
    await settleForScan(page);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .include('[role="dialog"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    if (accessibilityScanResults.violations.length > 0) {
      console.error(
        '[A11Y VIOLATIONS] ContactModal:\n',
        JSON.stringify(accessibilityScanResults.violations, null, 2)
      );
    }

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test('accessibility preferences dialog satisfies WCAG 2.2 AA', async ({ page }) => {
    await page.goto('/profile/about', { waitUntil: 'domcontentloaded' });
    await openDialog(
      page,
      page.getByRole('button', { name: /preferências de acessibilidade/i }).first()
    );
    await settleForScan(page);

    await expectNoViolations(page, 'AccessibilityPreferences', '[role="dialog"]');
  });

  for (const scheme of COLOR_SCHEMES) {
    test(`high contrast + larger text keep the profile accessible in ${scheme} mode`, async ({
      page,
    }) => {
      await page.addInitScript(
        ({ theme }) => {
          localStorage.setItem('theme', theme);
          localStorage.setItem(
            'missionapp_a11y_preferences_v1',
            JSON.stringify({
              state: { fontScale: 130, highContrast: true, underlineLinks: true },
              version: 1,
            })
          );
        },
        { theme: scheme }
      );
      await page.goto('/profile/about', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-a11y-contrast', 'high');
      await expect(page.locator('html')).toHaveAttribute('data-a11y-font-scale', '130');
      await page.getByRole('heading', { name: 'Sobre', exact: true }).waitFor();
      await settleForScan(page);

      // Larger text must not create horizontal scroll (WCAG 1.4.10 reflow).
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflows).toBe(false);
      await expectNoViolations(page, `High contrast profile [${scheme}]`);
    });
  }
});

test.describe('Keyboard and motion', () => {
  test.beforeEach(async ({ page }) => {
    await mockMissionarySession(page);
  });

  test('the skip link is the first tab stop and moves focus to main content', async ({ page }) => {
    await page.goto('/profile/about');
    await page.getByRole('heading', { name: 'Sobre', exact: true }).waitFor();
    // NOTE: the Suspense fallback renders its own shell (and <main>) until the
    // profile streams in; test the keyboard once the page has settled on one.
    await expect(page.locator('#main-content')).toHaveCount(1);

    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: /pular para o conteúdo principal/i });
    await expect(skip).toBeFocused();
    await expect(page.getByRole('link', { name: /pular para o conteúdo principal/i })).toHaveCount(
      1
    );

    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });

  test('Escape closes the preferences dialog and returns focus to its trigger', async ({
    page,
  }) => {
    await page.goto('/profile/about');
    const trigger = page.getByRole('button', { name: /preferências de acessibilidade/i }).first();
    await openDialog(page, trigger);

    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('the Sobre edit form shows errors next to the fields and focuses the first one', async ({
    page,
  }) => {
    await page.goto('/profile/about/edit');
    const city = page.getByLabel(/^cidade$/i).filter({ visible: true });
    await city.fill('');
    await page.getByRole('button', { name: /^salvar$/i }).click();

    await expect(city).toHaveAttribute('aria-invalid', 'true');
    await expect(city).toBeFocused();
    await expect(
      page.getByText(/preencha para salvar o local de atuação/i).filter({ visible: true })
    ).toBeVisible();
  });

  test('reduce motion stops the campaign carousel from advancing on its own', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/profile/campaign');
    const zoom = page.getByRole('button', { name: /ampliar imagem 1 de/i });
    await zoom.waitFor();

    await page.waitForTimeout(6000);

    await expect(page.getByRole('button', { name: /ampliar imagem 1 de/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /pausar troca automática/i })).toHaveCount(0);
  });
});
