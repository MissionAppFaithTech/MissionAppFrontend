import { expect, test, type Page } from '@playwright/test';
import { mockSession } from './support/session';

/** Pages of each kind: built on each visit, built in advance, and private. */
const PAGES = [
  ['/user/samuel_missionary', null],
  ['/', null],
  ['/profile/about', 'MISSIONARY'],
] as const;

/** What a text that became part of the page would try to run. */
async function tryToRun(page: Page) {
  return page.evaluate(async () => {
    const ran: string[] = [];
    Object.assign(window, { ran: (how: string) => ran.push(how) });

    const inline = document.createElement('script');
    try {
      inline.textContent = `window.ran('inline script')`;
    } catch {
      // Trusted Types refuses the text already here.
    }
    document.head.append(inline);

    const image = document.createElement('img');
    try {
      image.setAttribute('onerror', `window.ran('event attribute')`);
    } catch {
      // The same.
    }
    image.src = '/nada.png';
    document.body.append(image);

    const other = document.createElement('script');
    try {
      other.src = 'https://other.test/a.js';
    } catch {
      // The same.
    }
    document.head.append(other);

    // In its own turn: the browser lets the test tool's own code use `eval`.
    setTimeout(() => {
      try {
        (0, eval)(`window.ran('eval')`);
      } catch {
        // Blocked.
      }
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    return ran;
  });
}

test.describe('What the content rules block (ADR-0011)', () => {
  for (const [path, role] of PAGES) {
    test(`${path} runs nothing that is not ours`, async ({ page }) => {
      if (role) await mockSession(page, role);
      const outside: string[] = [];
      await page.route('https://other.test/**', async (route) => {
        outside.push(route.request().url());
        await route.fulfill({
          contentType: 'text/javascript',
          body: `window.ran('script of another server')`,
        });
      });
      await page.goto(path, { waitUntil: 'networkidle' });

      expect(await tryToRun(page)).toEqual([]);
      expect(outside).toEqual([]);
    });
  }

  test('sends nothing to another server', async ({ page }) => {
    const sent: string[] = [];
    await page.route('https://other.test/**', async (route) => {
      sent.push(route.request().url());
      await route.fulfill({ body: '' });
    });
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await fetch('https://other.test/fetch', { mode: 'no-cors' }).catch(() => {});
      navigator.sendBeacon('https://other.test/beacon', 'x');
      new Image().src = 'https://other.test/image';
      const form = document.createElement('form');
      form.action = 'https://other.test/form';
      document.body.append(form);
      form.submit();
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect(sent).toEqual([]);
    expect(new URL(page.url()).pathname).toBe('/login');
  });

  test('text with markup never becomes part of the page', async ({ page }) => {
    await page.goto('/explore', { waitUntil: 'networkidle' });
    const refused = await page.evaluate(() => {
      const box = document.createElement('div');
      try {
        box.innerHTML = '<img src="/nada.png">';
      } catch (error) {
        return (error as Error).name;
      }
      return 'accepted';
    });
    expect(refused).toBe('TypeError');
  });

  test('no other site can show a page inside its own', async ({ page, baseURL }) => {
    await page.route('https://other.test/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<iframe src="${baseURL}/login"></iframe>`,
      })
    );
    await page.goto('https://other.test/');
    await page.waitForTimeout(500);
    expect(page.frames()[1]?.url()).toMatch(/^chrome-error:/);
  });
});
