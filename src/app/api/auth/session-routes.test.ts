// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  LAPSED,
  OLDER,
  SESSION,
  backendError,
  backendMock,
  issuedSession,
  mockBackend,
  replayMock,
  signedRequest,
  pageRequest,
  resetActionHarness,
  sessionCookieNames,
  setCookie,
  sentCookies,
  signIn,
  signInLapsed,
  signInOnTwoTabs,
  signInTwice,
  signInWithUnknownKey,
  signOut,
} from '@/test/actionHarness';
import { actionKeys, issueClearReceipt } from '@/lib/session/clearReceipt';
import { POST as clearLocal } from './clear-local/route';
import { GET as localState } from './local-state/route';
import { POST as check } from './refresh/check/route';
import { POST as resume } from './refresh/resume/route';
import { POST as refresh } from './refresh/route';
import { GET as confirmSession } from './session/route';
import { testBrowserKey } from '@/test/sealedSession';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);

const post = (body: unknown) => pageRequest('/', { method: 'POST', body: JSON.stringify(body) });
const REFRESH = '/api/auth/refresh';
const signed = (session = LAPSED, path = REFRESH, data: object = { generation: 0 }) =>
  signedRequest(path, { session, data: { ...data } });
const renew = async (session = LAPSED) => refresh(await signed(session));
/** The API's answer to a renewal of the lapsed session. */
const nextSession = (overrides = {}) => ({
  data: issuedSession({
    ...LAPSED,
    generation: 1,
    accessExpiresAt: LAPSED.loginAt + 20_000,
    ...overrides,
  }),
});
const setCookies = (response: Response) => response.headers.getSetCookie();

beforeEach(() => {
  resetActionHarness();
});

describe('GET /api/auth/local-state', () => {
  it('tells what a tab needs to renew, and nothing about the person', async () => {
    const response = await localState();

    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      state: 'active',
      contextId: CONTEXT,
      generation: 0,
      accessExpiresAt: SESSION.accessExpiresAt,
      browserKey: SESSION.browserKey,
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('names the latest session and the older ones of the same person', async () => {
    signInOnTwoTabs();
    await expect((await localState()).json()).resolves.toEqual({
      state: 'several',
      latest: { contextId: CONTEXT, browserKey: SESSION.browserKey },
      older: [{ contextId: OLDER.contextId, browserKey: OLDER.browserKey }],
    });
  });

  it.each([
    ['absent', signOut],
    ['conflict', signInTwice],
    ['unavailable', signInWithUnknownKey],
  ])('is %s without one readable session', async (state, prepare) => {
    prepare();
    await expect((await localState()).json()).resolves.toEqual({ state });
  });
});

describe('GET /api/auth/session', () => {
  const ask = (contextId: string | null) => confirmSession(pageRequest('/', {}, contextId));

  it('tells the role once the API confirms the session, and nothing else', async () => {
    signIn();
    mockBackend({
      'GET /auth/session': () => ({
        data: { session: { sub: SESSION.sub, contextId: CONTEXT, role: 'MISSIONARY' } },
      }),
    });
    const response = await ask(CONTEXT);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({ data: { role: 'MISSIONARY' } });
  });

  it('is refused without the context of the session, before the API is asked', async () => {
    signIn();
    expect((await ask(null)).status).toBe(409);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/refresh', () => {
  it('waits, without speaking of a change, when nobody can tell whether it is repeated', async () => {
    signInLapsed();
    replayMock.reserve.mockResolvedValue('unknown');
    const response = await renew();
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      code: 'E_AUTH_UNAVAILABLE',
      message: 'Estamos restabelecendo o acesso. Tente novamente em instantes.',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  beforeEach(() => signInLapsed());

  it('exchanges the token and replaces the package in the same response', async () => {
    mockBackend({ 'POST /auth/refresh': () => nextSession() });

    const response = await renew();

    expect(backendMock.backendFetch).toHaveBeenCalledExactlyOnceWith('/auth/refresh', {
      method: 'POST',
      body: {
        sub: LAPSED.sub,
        fid: LAPSED.fid,
        writerEpoch: LAPSED.writerEpoch,
        generation: 0,
        refreshToken: LAPSED.refreshToken,
      },
      signed: expect.objectContaining({ browserKey: LAPSED.browserKey }),
      headers: {
        'x-missionapp-browser-binding': LAPSED.proofDigest,
        'x-missionapp-context': LAPSED.contextId,
      },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      data: {
        contextId: LAPSED.contextId,
        generation: 1,
        accessExpiresAt: LAPSED.loginAt + 20_000,
      },
    });
    const [added, removed] = setCookies(response);
    expect(added).toMatch(new RegExp(`^ma-tokens-${LAPSED.contextId}-1=ey.*HttpOnly`));
    expect(removed).toMatch(new RegExp(`^ma-tokens-${LAPSED.contextId}-0=;.*1970`));
    expect(setCookies(response)).toHaveLength(2);
  });

  it('spends no token when another tab has just renewed', async () => {
    signIn();
    const response = await renew(SESSION);
    expect(response.status).toBe(200);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(setCookies(response)).toEqual([]);
  });

  it.each([
    ['nobody is signed in', signOut, 401, 'E_SESSION_ENDED'],
    ['another account signed in', signIn, 409, 'E_CONTEXT_CHANGED'],
    ['there are two sessions', signInTwice, 409, 'E_SESSION_CONFLICT'],
    ['the cookie key is not here', signInWithUnknownKey, 503, 'E_COOKIE_KEY_UNAVAILABLE'],
  ])('sends nothing when %s', async (_when, prepare, status, code) => {
    prepare();
    const response = await renew();
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ code });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(setCookies(response)).toEqual([]);
  });

  it('refuses another site and a body it does not know', async () => {
    const foreign = await signed();
    foreign.headers.set('origin', 'https://evil.example');
    const refused = await refresh(foreign);
    expect(refused.status).toBe(403);
    await expect(refused.json()).resolves.toMatchObject({ code: 'E_FORBIDDEN' });
    const more = await signed(LAPSED, REFRESH, { generation: 0, more: 1 });
    expect((await refresh(more)).status).toBe(422);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('never spends the token of a renewal that another tab already received', async () => {
    const response = await refresh(await signed(LAPSED, REFRESH, { generation: 1 }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_GENERATION_CHANGED' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'E_REFRESH_REUSED'],
    [401, 'E_SESSION_ENDED'],
    [503, 'E_AUTH_UNAVAILABLE'],
  ])('passes on a %i %s without touching cookies', async (status, code) => {
    mockBackend({
      'POST /auth/refresh': () => {
        throw backendError(status, { message: 'Refused', code });
      },
    });
    const response = await renew();
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toMatchObject({ code });
    expect(setCookies(response)).toEqual([]);
  });

  it.each([
    ['is lost', () => Promise.reject(new TypeError('socket hang up'))],
    ['is incomplete', async () => ({ data: { accessToken: 'a' } })],
    ['is of another session', async () => nextSession({ contextId: CONTEXT })],
    ['skips a generation', async () => nextSession({ generation: 2 })],
  ])('is uncertain, and stores nothing, when the answer %s', async (_what, answer) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockImplementation(answer);

    const response = await renew();

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_REFRESH_UNCERTAIN' });
    expect(setCookies(response)).toEqual([]);
    consoleError.mockRestore();
  });
});

describe('POST /api/auth/refresh while the API is unreachable', () => {
  const failure = (code: string) =>
    Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(), { code }) });

  beforeEach(() => signInLapsed());

  it.each(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'])(
    'can be tried again after %s: the token never left',
    async (code) => {
      backendMock.backendFetch.mockRejectedValue(failure(code));
      const response = await renew();
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({ code: 'E_AUTH_UNAVAILABLE' });
      expect(setCookies(response)).toEqual([]);
    }
  );

  it.each(['UND_ERR_SOCKET', 'ECONNRESET', 'UND_ERR_HEADERS_TIMEOUT'])(
    'is uncertain after %s: the token may have been used',
    async (code) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      backendMock.backendFetch.mockRejectedValue(failure(code));
      const response = await renew();
      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toMatchObject({ code: 'E_REFRESH_UNCERTAIN' });
      consoleError.mockRestore();
    }
  );
});

describe('POST /api/auth/clear-local', () => {
  const cleared = (response: Response) => setCookies(response).map((line) => line.split('=')[0]);

  it('removes one session and leaves the others', async () => {
    signInTwice();
    const response = await clearLocal(post({ contextId: CONTEXT }));
    expect(response.status).toBe(204);
    expect(cleared(response)).toHaveLength(3);
    expect(cleared(response).every((name) => name.includes(CONTEXT))).toBe(true);
    expect(setCookies(response).every((line) => line.includes('1970'))).toBe(true);
  });

  describe('with the receipt of the conflict screen', () => {
    const receiptNow = () => issueClearReceipt(sentCookies(), actionKeys());

    it('removes every session cookie of the browser', async () => {
      signInTwice();
      setCookie('__Host-ma-device', 'this-browser');
      const response = await clearLocal(post({ receipt: await receiptNow() }));
      expect(response.status).toBe(204);
      expect(cleared(response).sort()).toEqual(sessionCookieNames().sort());
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    });

    it('removes nothing when the person has signed in since then', async () => {
      signInTwice();
      const receipt = await receiptNow();
      signIn();
      const response = await clearLocal(post({ receipt }));
      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toMatchObject({ code: 'E_CONTEXT_CHANGED' });
      expect(cleared(response)).toEqual([]);
    });

    it.each([{}, { receipt: '' }, { receipt: 'forged' }])(
      'removes nothing with %o',
      async (body) => {
        signInTwice();
        const response = await clearLocal(post(body));
        expect([409, 422]).toContain(response.status);
        expect(cleared(response)).toEqual([]);
      }
    );
  });

  it('refuses another site and an invalid session', async () => {
    const foreign = post({ contextId: CONTEXT });
    foreign.headers.delete('origin');
    const refused = await clearLocal(foreign);
    expect(refused.status).toBe(403);
    await expect(refused.json()).resolves.toEqual({
      message: 'Não foi possível processar o pedido.',
    });
    expect(cleared(refused)).toEqual([]);
    expect((await clearLocal(post({ contextId: 'x' }))).status).toBe(422);
  });
});

describe('a renewal whose answer was lost', () => {
  const CHECK = '/api/auth/refresh/check';
  const RESUME = '/api/auth/refresh/resume';
  beforeEach(() => signInLapsed());

  it.each(['current', 'recoverable', 'old'])(
    'check tells %s and touches nothing',
    async (state) => {
      mockBackend({ 'POST /auth/refresh/check': () => ({ data: { state } }) });
      const response = await check(await signed(LAPSED, CHECK));
      await expect(response.json()).resolves.toEqual({ data: { state } });
      expect(setCookies(response)).toEqual([]);
    }
  );

  it('check says nothing of a renewal that another tab already received', async () => {
    const response = await check(await signed(LAPSED, CHECK, { generation: 1 }));
    expect(response.status).toBe(409);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('an unknown state is not an answer', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({ 'POST /auth/refresh/check': () => ({ data: { state: 'x' } }) });
    expect((await check(await signed(LAPSED, CHECK))).status).toBe(502);
    consoleError.mockRestore();
  });

  it('resume brings the renewed package like the renewal would', async () => {
    mockBackend({ 'POST /auth/refresh/resume': () => nextSession() });
    const response = await resume(await signed(LAPSED, RESUME));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ data: { generation: 1 } });
    expect(setCookies(response)).toHaveLength(2);
  });

  it('a late resume is refused without touching the cookies', async () => {
    mockBackend({
      'POST /auth/refresh/resume': () => {
        const code = 'E_REFRESH_RECOVERY_EXPIRED';
        throw backendError(409, { message: 'late', code });
      },
    });
    const response = await resume(await signed(LAPSED, RESUME));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_REFRESH_RECOVERY_EXPIRED' });
    expect(setCookies(response)).toEqual([]);
  });

  it.each([
    ['renewal', REFRESH, refresh],
    ['check', CHECK, check],
    ['resume', RESUME, resume],
  ])('cookies copied to another browser get no %s', async (_name, path, route) => {
    const { privateJwk } = testBrowserKey();
    const data = { generation: 0 };
    const response = await route(await signedRequest(path, { session: LAPSED, data, privateJwk }));
    expect(response.status).toBe(403);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(setCookies(response)).toEqual([]);
  });

  it('a request copied on the way works once, on one route only', async () => {
    mockBackend({ 'POST /auth/refresh/check': () => ({ data: { state: 'current' } }) });
    const request = await signed(LAPSED, CHECK);
    const [copy, elsewhere] = [request.clone(), request.clone()];
    expect((await check(request)).status).toBe(200);
    expect((await check(copy)).status).toBe(409);
    expect((await refresh(new Request(`http://localhost:3000${REFRESH}`, elsewhere))).status).toBe(
      403
    );
    expect(replayMock.reserve).toHaveBeenCalledTimes(2);
  });
});
