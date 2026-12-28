import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  LAPSED,
  SESSION,
  backendError,
  backendMock,
  issuedSession,
  mockBackend,
  pageRequest,
  resetActionHarness,
  sessionCookieNames,
  setCookie,
  signIn,
  signInLapsed,
  signInTwice,
  signInWithUnknownKey,
  signOut,
} from '@/test/actionHarness';
import { POST as clearLocal } from './clear-local/route';
import { GET as localState } from './local-state/route';
import { POST as refresh } from './refresh/route';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const post = (body: unknown) => pageRequest('/', { method: 'POST', body: JSON.stringify(body) });
const renew = (expectedContextId = LAPSED.contextId) => refresh(post({ expectedContextId }));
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
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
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

describe('POST /api/auth/refresh', () => {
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
    const response = await renew(CONTEXT);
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
    const foreign = post({ expectedContextId: LAPSED.contextId });
    foreign.headers.set('origin', 'https://evil.example');
    expect((await refresh(foreign)).status).toBe(403);
    expect((await refresh(post({ expectedContextId: LAPSED.contextId, more: 1 }))).status).toBe(
      422
    );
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

  it('removes every session cookie of the browser when nothing is named', async () => {
    signInTwice();
    setCookie('__Host-ma-device', 'this-browser');
    const response = await clearLocal(post({}));
    expect(cleared(response).sort()).toEqual(sessionCookieNames().sort());
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('refuses another site and an invalid session', async () => {
    const foreign = post({});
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
