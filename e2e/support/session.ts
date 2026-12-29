import { createHash } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { parseSessionKeys, type SessionContents } from '@/lib/session/sealedSession';
import { cookiesForSignIn } from '@/lib/session/sessionCookies';
import { testSession } from '@/test/sealedSession';
import missionaryProfile from './missionary-profile.json';
import { SESSION_COOKIE_ACTIVE_KID, SESSION_COOKIE_KEYS_JSON } from './session-keys';

/**
 * Same shape as `GET /api/account/profile` for a missionary owner. The fake
 * backend (`mock-api.mjs`) serves it to the server-rendered owner pages.
 */
export const missionaryProfileFixture = missionaryProfile;

export type E2eSessionRole = 'MISSIONARY' | 'SUPPORTER' | 'ADMIN';

type SessionOptions = {
  context?: BrowserContext;
  /** Seconds since the sign-in; above 5,400 the access is over. */
  age?: number;
};

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** The API knows people by UUID and the fake one by a readable name. */
function userIdOf(name: string) {
  const hex = createHash('sha256').update(name).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Signs a fake user in without a backend: seals the session cookies like the server
 * does (ADR-0010). The access token is the unsigned one `mock-api.mjs` understands.
 */
export async function mockSession(
  page: Page,
  role: E2eSessionRole,
  sub = `e2e-${role.toLowerCase()}`,
  { context = page.context(), age = 0 }: SessionOptions = {}
) {
  const accessToken = `${base64url({ alg: 'HS256' })}.${base64url({ sub, role })}.e2e`;
  const { contents, proof, privateJwk } = testSession({
    role,
    sub: userIdOf(sub),
    accessToken,
    loginAt: Math.floor(Date.now() / 1000) - age,
  });
  const keys = parseSessionKeys(SESSION_COOKIE_KEYS_JSON, SESSION_COOKIE_ACTIVE_KID);
  const cookies = await cookiesForSignIn(contents, proof, keys);
  const { origin } = new URL(process.env.BASE_URL || 'http://localhost:3000');
  await context.addCookies(
    // `next start` runs in production, where the names carry the `__Host-` prefix.
    cookies.map(({ name, value, options }) => ({
      name: `__Host-${name}`,
      value,
      url: `${origin.replace('http:', 'https:')}/`,
      httpOnly: true,
      secure: true,
      sameSite: 'Lax' as const,
      expires: Math.floor(options.expires.getTime() / 1000),
    }))
  );
  await context.addInitScript(keepKey, { origin, privateJwk, ...contents });
  return contents;
}

type KeptKey = Pick<SessionContents, 'browserJwk' | 'browserKey' | 'generation'> & {
  origin: string;
  privateJwk: JsonWebKey;
};

/** Runs in the page: stores the session's key as the sign-in would (`browserKeys.ts`). */
async function keepKey({ origin, privateJwk, browserJwk, browserKey, generation }: KeptKey) {
  if (location.origin !== origin) return;
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  const privateKey = await crypto.subtle.importKey('jwk', privateJwk, algorithm, false, ['sign']);
  const opening = indexedDB.open('ma-keys', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
  opening.onsuccess = () => {
    const key = { privateKey, publicJwk: browserJwk, thumbprint: browserKey, generation };
    opening.result.transaction('keys', 'readwrite').objectStore('keys').put(key, browserKey);
    opening.result.close();
  };
}

/** {@link mockSession} for a missionary; the profile comes from `mock-api.mjs`. */
export async function mockMissionarySession(
  page: Page,
  context: BrowserContext = page.context(),
  /** A user of its own keeps a spec's saves away from the other specs. */
  sub = 'e2e-user'
) {
  return mockSession(page, 'MISSIONARY', sub, { context });
}
