import { expect, vi } from 'vitest';
import { isSessionCookie } from '@/lib/session/names';
import { sessionKeys, type SessionContents } from '@/lib/session/sealedSession';
import { cookiesForSignIn } from '@/lib/session/sessionCookies';
import type { ReplayStore } from '@/lib/signature/verifyRequest';
import { signRequest } from '@/lib/signature/signRequest';
import { randomKey, testBrowserKey, testKeys, testSession } from '@/test/sealedSession';

/**
 * Test doubles for Server Actions (ADR-0006). Wire them in a test file with:
 *
 *   vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
 *   vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
 *   vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
 *
 * and, for the signed routes (which run in `@vitest-environment node`):
 *
 *   vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);
 *
 * This module never imports the real backend client, so the mocks stay isolated.
 */

class BackendApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body?: unknown
  ) {
    super(message);
    this.name = 'BackendApiError';
  }
}

export const backendMock = {
  backendFetch: vi.fn(),
  BackendApiError,
};

const usedNumbers = new Set<string>();
const reserve = vi.fn<ReplayStore['reserve']>();
/** Accepts each one-time number once. */
export const replayMock = { replayStore: (): ReplayStore => ({ reserve }), reserve };

export const cacheMock = {
  io: vi.fn(async () => undefined),
  updateTag: vi.fn(),
  revalidateTag: vi.fn(),
  refresh: vi.fn(),
};

process.env.SESSION_COOKIE_KEYS_JSON ??= JSON.stringify({ test: randomKey() });
process.env.SESSION_COOKIE_ACTIVE_KID ??= 'test';
process.env.SESSION_ACTION_KEYS_JSON ??= JSON.stringify({ receipts: randomKey() });
process.env.SESSION_ACTION_ACTIVE_KID ??= 'receipts';

type CookieWrite = { name: string; value: string; expires?: Date };

const jar = new Map<string, string>();
/** Every `cookies().set` call, in order. */
export const cookieWrites: CookieWrite[] = [];

const cookieStore = {
  get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
  set: (name: string, value: string, options?: { expires?: Date; maxAge?: number }) => {
    cookieWrites.push({ name, value, expires: options?.expires });
    if (options?.maxAge === 0 || options?.expires?.getTime() === 0) jar.delete(name);
    else jar.set(name, value);
  },
};

const cookieHeader = () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');

/** What the browser sends now. */
export const sentCookies = () => cookieHeader();

export const headersMock = {
  cookies: vi.fn(async () => cookieStore),
  headers: vi.fn(async () => new Headers(jar.size > 0 ? { cookie: cookieHeader() } : {})),
};

const { contents, proof, privateJwk } = testSession({ role: 'MISSIONARY' });
/** The signed-in session of the harness. */
export const SESSION = contents;
/** The session a page opened by this browser sends back. */
export const CONTEXT = contents.contextId;
/** Credentials the API must receive, whatever else the call carries. */
export const ON_SESSION = expect.objectContaining({
  accessToken: contents.accessToken,
  proofDigest: contents.proofDigest,
  contextId: contents.contextId,
});

const signedIn = await cookiesForSignIn(contents, proof, sessionKeys());
const lapsed = testSession({
  role: 'MISSIONARY',
  loginAt: Math.floor(Date.now() / 1000) - 10_000,
});
/** A session whose access ended, but which can still be renewed. */
export const LAPSED = lapsed.contents;
const lapsedCookies = await cookiesForSignIn(lapsed.contents, lapsed.proof, sessionKeys());

const foreign = await cookiesForSignIn(contents, proof, testKeys('not-here'));

function resetJar(cookies: { name: string; value: string }[]) {
  jar.clear();
  cookieWrites.length = 0;
  for (const { name, value } of cookies) jar.set(name, value);
}

/** The browser holds the harness's session. */
export const signIn = () => resetJar(signedIn);
/** The browser holds a session whose access ended. */
export const signInLapsed = () => resetJar(lapsedCookies);
/** The browser holds a session sealed with a key this server does not have. */
export const signInWithUnknownKey = () => resetJar(foreign);
/** The browser holds nothing. */
export const signOut = () => resetJar([]);
/** The browser holds two sessions at once. */
export const signInTwice = () => resetJar([...signedIn, ...lapsedCookies]);

/** Older sign-ins of the people of `SESSION` and `LAPSED`, as when two tabs sign in at once. */
const [older, lapsedOlder] = [contents, lapsed.contents].map(({ sub, loginAt }) =>
  testSession({ role: 'MISSIONARY', sub, loginAt: loginAt - 5 })
);
export const OLDER = older.contents;
export const LAPSED_OLDER = lapsedOlder.contents;
const olderCookies = await cookiesForSignIn(older.contents, older.proof, sessionKeys());
const lapsedOlderCookies = await cookiesForSignIn(
  lapsedOlder.contents,
  lapsedOlder.proof,
  sessionKeys()
);
/** The browser holds two sessions of one person. */
export const signInOnTwoTabs = () => resetJar([...olderCookies, ...signedIn]);
/** The same, after the access of both ended. */
export const signInLapsedOnTwoTabs = () => resetJar([...lapsedOlderCookies, ...lapsedCookies]);

/** Puts a cookie in the jar as if the browser had sent it (no write is recorded). */
export function setCookie(name: string, value: string) {
  jar.set(name, value);
}

/** A BFF request as a page of this site sends it, with the session it was opened with. */
export function pageRequest(
  path = '/',
  init: RequestInit = {},
  contextId: string | null = CONTEXT
) {
  const headers = new Headers(init.headers);
  headers.set('origin', 'http://localhost:3000');
  headers.set('host', 'localhost:3000');
  if (contextId) headers.set('x-missionapp-context', contextId);
  return new Request(new URL(path, 'http://localhost:3000'), { ...init, headers });
}

/** Private keys of the harness's sessions, which only their browsers have. */
const browserKeys = new Map<string, JsonWebKey>([
  [contents.contextId, privateJwk],
  [lapsed.contents.contextId, lapsed.privateJwk],
  [older.contents.contextId, older.privateJwk],
  [lapsedOlder.contents.contextId, lapsedOlder.privateJwk],
]);

type SignedParts = {
  /** Session that signs; `null` signs an entry with the new key in `data`. */
  session?: SessionContents;
  contextId?: string;
  data?: Record<string, unknown>;
  privateJwk?: JsonWebKey;
  method?: string;
};

/** A request signed as the session's own browser signs it. */
export async function signedParts(
  path: string,
  {
    session = SESSION,
    contextId = session.contextId,
    data = {},
    privateJwk: other,
    method = 'POST',
  }: SignedParts = {}
) {
  const jwk = other ?? browserKeys.get(session.contextId)!;
  const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
  const privateKey = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['sign']);
  const url = `http://localhost:3000${path}`;
  const key = { privateKey, thumbprint: session.browserKey };
  return signRequest(key, { method, url, contextId, data });
}

export async function signedRequest(path: string, parts?: SignedParts) {
  const method = parts?.method ?? 'POST';
  return pageRequest(path, { method, ...(await signedParts(path, parts)) }, null);
}

/** A sign-in or sign-up signed with the new key it presents. */
export async function signedEntry(path: string, data: Record<string, unknown>) {
  const { browserJwk, browserKey, privateJwk: own } = testBrowserKey();
  const request = await signedRequest(path, {
    session: { ...SESSION, browserKey },
    contextId: 'bootstrap',
    data: { ...data, publicKey: browserJwk },
    privateJwk: own,
  });
  return { request, browserJwk, browserKey };
}

export const sessionCookieNames = () => [...jar.keys()].filter(isSessionCookie);

/** What the API answers to a sign-in, for the browser proof it received. */
export function issuedSession(overrides: Partial<SessionContents> = {}) {
  const {
    exp,
    proofDigest: _digest,
    browserJwk: _jwk,
    browserKey: _key,
    accessToken,
    refreshToken,
    ...session
  } = {
    ...testSession().contents,
    ...overrides,
  };
  return { accessToken, refreshToken, session: { ...session, absoluteExpiresAt: exp } };
}

type FetchOptions = {
  method?: string;
  body?: unknown;
  session?: { accessToken: string };
  headers?: Record<string, string>;
};
export type BackendRoute = (options: FetchOptions) => unknown;

/** Routes mocked backend calls by `"<METHOD> <path>"`; unknown routes fail the test. */
export function mockBackend(routes: Record<string, BackendRoute>) {
  backendMock.backendFetch.mockImplementation(async (path: string, options: FetchOptions = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (!handler) throw new Error(`Unexpected backend call: ${options.method ?? 'GET'} ${path}`);
    return handler(options);
  });
}

export function backendError(status: number, body?: unknown) {
  return new BackendApiError(`Erro na API (${status})`, status, body);
}

export function resetActionHarness() {
  backendMock.backendFetch.mockReset();
  headersMock.headers.mockClear();
  cacheMock.updateTag.mockReset();
  cacheMock.revalidateTag.mockReset();
  cacheMock.refresh.mockReset();
  usedNumbers.clear();
  reserve.mockReset().mockImplementation(async (key, nonce) => {
    const name = `${key}:${nonce}`;
    if (usedNumbers.has(name)) return 'repeated';
    usedNumbers.add(name);
    return 'reserved';
  });
  signIn();
}
