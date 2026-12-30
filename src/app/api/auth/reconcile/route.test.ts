// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  LAPSED,
  LAPSED_OLDER,
  OLDER,
  SESSION,
  backendError,
  backendMock,
  mockBackend,
  replayMock,
  resetActionHarness,
  setCookie,
  signIn,
  signOut,
  signInLapsedOnTwoTabs,
  signInOnTwoTabs,
  signInTwice,
  signedParts,
  signedRequest,
} from '@/test/actionHarness';
import { cookiesOf } from '@/lib/session/names';
import { sessionKeys } from '@/lib/session/sealedSession';
import { cookiesForSignIn } from '@/lib/session/sessionCookies';
import { testBrowserKey, testSession } from '@/test/sealedSession';
import { POST as reconcile } from './route';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);

const PATH = '/api/auth/reconcile';
const CONFIRM = 'GET /auth/session';
const confirmed = { [CONFIRM]: () => ({ data: { user: { id: SESSION.sub } } }) };
const older = [{ contextId: OLDER.contextId }];
const ask = async (parts: Parameters<typeof signedRequest>[1] = {}) =>
  reconcile(await signedRequest(PATH, { data: { older }, ...parts }));
/** Cookies that an answer changes in the browser; the ones it ends come without a value. */
const changed = (response: Response) =>
  response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]);
const ended = (contextId: string) => cookiesOf(contextId).map((name) => `${name}=`);

beforeEach(() => {
  resetActionHarness();
  signInOnTwoTabs();
});

describe('POST /api/auth/reconcile', () => {
  it('keeps the latest sign-in, once the API confirms it, and removes the older ones', async () => {
    mockBackend(confirmed);

    const response = await ask();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const { contextId, accessExpiresAt } = SESSION;
    await expect(response.json()).resolves.toEqual({ data: { contextId, accessExpiresAt } });
    expect(changed(response)).toEqual(ended(OLDER.contextId));
  });

  it('never chooses between two people', async () => {
    signInTwice();
    const response = await ask({ data: { older: [{ contextId: LAPSED.contextId }] } });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_SESSION_CONFLICT' });
    expect(changed(response)).toEqual([]);
  });

  it.each([
    ['current', 200],
    ['recoverable', 200],
    ['old', 409],
  ])('after the access ended, asks about the token instead: %s', async (state, expected) => {
    signInLapsedOnTwoTabs();
    mockBackend({ 'POST /auth/refresh/check': () => ({ data: { state } }) });
    const response = await ask({
      session: LAPSED,
      data: { older: [{ contextId: LAPSED_OLDER.contextId }] },
    });
    expect(response.status).toBe(expected);
    expect(changed(response)).toEqual(expected === 200 ? ended(LAPSED_OLDER.contextId) : []);
  });

  it('ends an older session on the API only when its own key asked', async () => {
    const farewell = await signedParts('/api/auth/logout', { session: OLDER });
    mockBackend({ ...confirmed, 'DELETE /auth/logout': () => null });

    await ask({ data: { older: [{ ...older[0], farewell }] } });

    const farewells = backendMock.backendFetch.mock.calls.filter(
      ([path]) => path === '/auth/logout'
    );
    expect(farewells).toHaveLength(1);
    expect(farewells[0][1]).toMatchObject({
      body: { fid: OLDER.fid },
      signed: { browserKey: OLDER.browserKey },
    });
  });

  it('removes nothing with copied cookies, or signed by the key of the older session', async () => {
    const attempts = [{ privateJwk: testBrowserKey().privateJwk }, { session: OLDER }];
    for (const parts of attempts) {
      const response = await ask(parts);
      expect([403, 409]).toContain(response.status);
      expect(changed(response)).toEqual([]);
    }
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['another session arrived', [...older, { contextId: randomUUID() }]],
    ['one was not seen', []],
    ['it names the latest', [...older, { contextId: CONTEXT }]],
  ])('removes nothing when the page saw other sessions: %s', async (_what, seen) => {
    const response = await ask({ data: { older: seen } });
    expect([409, 422]).toContain(response.status);
    expect(changed(response)).toEqual([]);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('removes nothing when only one of two older sessions was seen', async () => {
    const { contents, proof } = testSession({ sub: SESSION.sub, loginAt: SESSION.loginAt - 9 });
    for (const { name, value } of await cookiesForSignIn(contents, proof, sessionKeys())) {
      setCookie(name, value);
    }
    const unseen = await ask({ data: { older: [...older, { contextId: randomUUID() }] } });
    expect(unseen.status).toBe(409);
    expect(changed(unseen)).toEqual([]);

    mockBackend(confirmed);
    const both = await ask({ data: { older: [...older, { contextId: contents.contextId }] } });
    expect(both.status).toBe(200);
    expect(changed(both).toSorted()).toEqual(
      [...ended(OLDER.contextId), ...ended(contents.contextId)].toSorted()
    );
  });

  it('has nothing to do with a single session', async () => {
    signIn();
    const response = await ask();
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_CONTEXT_CHANGED' });
    expect(changed(response)).toEqual([]);

    signOut();
    expect((await ask()).status).toBe(401);
  });

  it('confirms with the access of the latest session, never of an older one', async () => {
    mockBackend(confirmed);
    await ask();
    expect(backendMock.backendFetch).toHaveBeenCalledExactlyOnceWith(
      '/auth/session',
      expect.objectContaining({
        session: expect.objectContaining({ accessToken: SESSION.accessToken }),
      })
    );
  });

  it.each([
    [401, { code: 'E_SESSION_ENDED' }, 409, 'E_SESSION_CONFLICT'],
    [503, { code: 'E_AUTHORITY_UNAVAILABLE' }, 503, 'E_AUTHORITY_UNAVAILABLE'],
  ])('never falls back to an older session when the API answers %i', async (...facts) => {
    const [status, body, expected, code] = facts;
    mockBackend({
      [CONFIRM]: () => {
        throw backendError(status, body);
      },
    });
    const response = await ask();
    expect(response.status).toBe(expected);
    await expect(response.json()).resolves.toMatchObject({ code });
    expect(changed(response)).toEqual([]);
  });

  it('waits when nobody can tell whether the request is repeated', async () => {
    replayMock.reserve.mockResolvedValue('unknown');
    const response = await ask();
    expect(response.status).toBe(503);
    expect(changed(response)).toEqual([]);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
