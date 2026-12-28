import { setTimeout as delay } from 'node:timers/promises';
import type { BrowserContext, Cookie, Page } from '@playwright/test';
import { openSession, sealSession, sessionKeys } from '../../src/lib/session/sealedSession';

/** `next start` runs in production, where the session cookies have this prefix. */
const SESSION_COOKIE = /^__Host-ma-(proof|tokens)-/;

export const isSessionCookie = (name: string) => SESSION_COOKIE.test(name);

export const sessionCookies = async (context: BrowserContext) =>
  (await context.cookies()).filter(({ name }) => isSessionCookie(name));

async function tokensCookie(context: BrowserContext): Promise<Cookie> {
  const found = (await sessionCookies(context)).filter(({ name }) => name.includes('tokens'));
  if (found.length !== 1) throw new Error(`expected one package, found ${found.length}`);
  return found[0];
}

/** What the site's server knows about this browser's session. Only the tests can look. */
export async function currentSession(context: BrowserContext) {
  const session = await openSession((await tokensCookie(context)).value, sessionKeys());
  if (!session) throw new Error('the package does not open');
  return session;
}

/**
 * Lets 90 minutes "pass" for the site: seals the same session again with an access that
 * lasted one second. The refresh token stays the real one, which the real API then rotates.
 */
export async function endAccess(context: BrowserContext) {
  const cookie = await tokensCookie(context);
  const session = await currentSession(context);
  const accessExpiresAt = session.loginAt + 1;
  while (Date.now() / 1000 < accessExpiresAt) await delay(50);
  const { v: _v, aud: _aud, ...contents } = { ...session, accessExpiresAt };
  await context.addCookies([{ ...cookie, value: await sealSession(contents, sessionKeys()) }]);
  return session;
}

/** Counts the renewals that leave this browser. */
export function countRenewals(target: Page | BrowserContext) {
  const renewals: string[] = [];
  const onRequest = (request: { url(): string }) => {
    if (request.url().endsWith('/api/auth/refresh')) renewals.push(request.url());
  };
  // Both emit `request`; the union only confuses the overloads.
  (target as BrowserContext).on('request', onRequest);
  return renewals;
}

/** Headers of a request to the site's own API, as its pages send them. */
export const pageHeaders = async (context: BrowserContext) => ({
  'x-missionapp-context': (await currentSession(context)).contextId,
});
