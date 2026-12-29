import { test as base, expect, type BrowserContext } from '@playwright/test';

type Blocked = { page: string; rule: string; blocked: string; sample: string };

/**
 * Every spec of this folder also proves the script rules (ADR-0011): whatever it does, with
 * uploads, videos, donations or two accounts, no page may have anything blocked.
 */
export const test = base.extend<{ nothingBlocked: void }>({
  nothingBlocked: [
    async ({ context, browser }, use) => {
      const blocked: Blocked[] = [];
      // Playwright photographs each extra window as it closes, and in WebKit it adds a style
      // to the page for that. Nothing of the site runs from then on.
      const closing = new Set<BrowserContext>();
      const watch = async (opened: BrowserContext) => {
        await opened.exposeBinding('reportBlocked', (_source, item: Blocked) => {
          if (!closing.has(opened)) blocked.push(item);
        });
        await opened.addInitScript(() => {
          // A video player is another site's page, with rules of its own.
          if (window !== window.top) return;
          const { reportBlocked } = window as unknown as { reportBlocked: (item: Blocked) => void };
          document.addEventListener('securitypolicyviolation', (event) =>
            reportBlocked({
              page: window.location.pathname,
              rule: event.effectiveDirective,
              blocked: event.blockedURI,
              sample: event.sample,
            })
          );
        });
      };
      await watch(context);

      const openContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const opened = await openContext(options);
        await watch(opened);
        const close = opened.close.bind(opened);
        opened.close = (reason) => {
          closing.add(opened);
          return close(reason);
        };
        return opened;
      };
      await use();
      browser.newContext = openContext;
      expect(blocked).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
