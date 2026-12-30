// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { proofDigest } from '@/lib/session/proof';
import { readSession } from '@/lib/session/readSession';
import { sessionKeys } from '@/lib/session/sealedSession';
import {
  LAPSED,
  SESSION,
  backendError,
  backendMock,
  cookieWrites,
  headersMock,
  issuedSession,
  mockBackend,
  replayMock,
  resetActionHarness,
  sessionCookieNames,
  setCookie,
  signInLapsed,
  signOut,
  signedEntry,
  signedParts,
  signedRequest,
} from '@/test/actionHarness';
import { testBrowserKey } from '@/test/sealedSession';
import { POST as endSessions } from './end-sessions/route';
import { POST as login } from './login/route';
import { POST as logout } from './logout/route';
import { POST as signup } from './signup/route';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);

const user = { id: 'usr-1', fullName: 'Ana', email: null, role: 'MISSIONARY' };
const encryptedEnvelope = 'jwe.sealed.envelope.payload.0123456789abcdef';
const LOGIN = '/api/auth/login';
const LOGOUT = '/api/auth/logout';

beforeEach(() => resetActionHarness());

/** The session in the browser's jar, opened as the next request would. */
async function storedSession() {
  const sent = await headersMock.headers();
  const reading = await readSession(sent.get('cookie'), sessionKeys);
  return reading.kind === 'session' ? reading.session : reading.kind;
}

type Sent = { headers: Record<string, string>; signed?: { browserKey: string } };
const sentTo = (path: string) =>
  backendMock.backendFetch.mock.calls.find(([called]) => called === path)?.[1] as Sent;

describe('POST /api/auth/login', () => {
  it('stores the session sealed, tied to this browser and its key', async () => {
    signOut();
    const issued = issuedSession();
    mockBackend({ 'POST /auth/login': () => ({ data: { user, ...issued } }) });
    const { request, browserJwk, browserKey } = await signedEntry(LOGIN, { encryptedEnvelope });

    const response = await login(request);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body = await response.json();
    const { contextId, accessExpiresAt } = issued.session;
    expect(body).toEqual({ data: { user, contextId, accessExpiresAt } });
    const sent = sentTo('/auth/login');
    expect(sent).toMatchObject({ method: 'POST', body: { encryptedEnvelope } });
    expect(sent.signed?.browserKey).toBe(browserKey);
    const binding = sent.headers['x-missionapp-browser-binding'];
    expect(await storedSession()).toMatchObject({
      contextId: issued.session.contextId,
      accessToken: issued.accessToken,
      proofDigest: binding,
      browserJwk,
      browserKey,
    });
    // The proof itself is only in its own cookie: the API and the page see a digest.
    const proof = cookieWrites.find(({ value }) => proofDigest(value) === binding)?.value;
    expect(proof).toBeDefined();
    expect(JSON.stringify([body, sent])).not.toContain(proof);
    expect(JSON.stringify(cookieWrites)).not.toContain(issued.refreshToken);
    expect(backendMock.backendFetch).toHaveBeenCalledTimes(1);
  });

  it('takes the place of the session the browser had, and ends it when its key asked', async () => {
    setCookie('__Host-ma-device', 'this-browser');
    const issued = issuedSession({ role: 'ADMIN' });
    mockBackend({
      'POST /auth/login': () => ({ data: { user, ...issued } }),
      'DELETE /auth/logout': () => null,
    });
    const farewell = await signedParts(LOGOUT);

    await login((await signedEntry(LOGIN, { encryptedEnvelope, farewell })).request);

    expect(await storedSession()).toMatchObject({ contextId: issued.session.contextId });
    expect(cookieWrites.map(({ name }) => name)).not.toContain('__Host-ma-device');
    expect(sentTo('/auth/logout')).toMatchObject({
      body: { fid: SESSION.fid },
      signed: { browserKey: SESSION.browserKey },
    });
  });

  it.each([
    ['nobody asked', async () => undefined],
    ['another key asked', () => signedParts(LOGOUT, { privateJwk: testBrowserKey().privateJwk })],
    ['another session asked', () => signedParts(LOGOUT, { contextId: LAPSED.contextId })],
  ])('with cookies copied from a victim, does not end their session when %s', async (_w, ask) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({ 'POST /auth/login': () => ({ data: { user, ...issuedSession() } }) });
    const farewell = await ask();
    const data = { encryptedEnvelope, ...(farewell ? { farewell } : {}) };

    expect((await login((await signedEntry(LOGIN, data)).request)).status).toBe(200);

    expect(sentTo('/auth/logout')).toBeUndefined();
    consoleError.mockRestore();
  });

  it('refuses a public key that is not the one that signed', async () => {
    const { request } = await signedEntry(LOGIN, { encryptedEnvelope });
    const { browserJwk } = testBrowserKey();
    const swapped = await signedRequest(LOGIN, {
      contextId: 'bootstrap',
      data: { encryptedEnvelope, publicKey: browserJwk },
    });
    const statuses = [(await login(swapped)).status, (await login(request.clone())).status];
    expect(statuses[0]).toBe(403);
    // Once the same bytes were accepted, they are never accepted again.
    expect(statuses[1]).not.toBe(403);
    expect((await login(request)).status).toBe(409);
    expect(backendMock.backendFetch).toHaveBeenCalledTimes(1);
  });

  it('stores nothing when the answer is incomplete', async () => {
    signOut();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({ 'POST /auth/login': () => ({ data: { user, accessToken: 'acc' } }) });
    const response = await login((await signedEntry(LOGIN, { encryptedEnvelope })).request);
    expect(response.status).toBe(502);
    expect(cookieWrites).toEqual([]);
    consoleError.mockRestore();
  });

  it('never accepts a password outside the envelope', async () => {
    const data = { login: 'ana@example.com', password: 'Secret123!' };
    const response = await login((await signedEntry(LOGIN, data)).request);
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({ message: 'Dados de login inválidos' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('maps wrong credentials to pt-BR and sets no cookie', async () => {
    signOut();
    mockBackend({
      'POST /auth/login': () => {
        const code = 'E_INVALID_CREDENTIALS';
        throw backendError(400, { message: 'Invalid user credentials', code });
      },
    });
    const response = await login((await signedEntry(LOGIN, { encryptedEnvelope })).request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      message: 'E-mail ou senha incorretos. Verifique suas credenciais e tente novamente.',
      code: 'E_INVALID_CREDENTIALS',
    });
    expect(cookieWrites).toEqual([]);
  });

  it('answers 502 with the fallback when the API is unreachable', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockRejectedValue(new TypeError('fetch failed'));
    const response = await login((await signedEntry(LOGIN, { encryptedEnvelope })).request);
    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      message: 'Não foi possível conectar ao servidor de autenticação',
    });
    consoleError.mockRestore();
  });

  it('waits, without asking the API, when nobody can tell whether it is repeated', async () => {
    replayMock.reserve.mockResolvedValue('unknown');
    const response = await login((await signedEntry(LOGIN, { encryptedEnvelope })).request);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_AUTH_UNAVAILABLE' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('says how long to wait while the store of the numbers is too new', async () => {
    replayMock.reserve.mockResolvedValue({ retryAfterSeconds: 40 });
    const response = await login((await signedEntry(LOGIN, { encryptedEnvelope })).request);
    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('40');
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('refuses a page of another site, even with a right signature', async () => {
    const { request } = await signedEntry(LOGIN, { encryptedEnvelope });
    request.headers.set('origin', 'https://evil.example');
    expect((await login(request)).status).toBe(403);
    expect(replayMock.reserve).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/signup', () => {
  const SIGNUP = '/api/auth/signup';
  const input = {
    fullName: 'Ana Souza',
    username: 'ana_souza',
    gender: 'FEMALE',
    encryptedEnvelope,
  };

  it('creates the account and signs the person in with the same key', async () => {
    signOut();
    const issued = issuedSession();
    mockBackend({ 'POST /accounts': () => ({ data: { user, ...issued } }) });
    const { request, browserKey } = await signedEntry(SIGNUP, input);

    const response = await signup(request);

    expect(response.status).toBe(201);
    const { contextId, accessExpiresAt } = issued.session;
    await expect(response.json()).resolves.toEqual({
      data: { user, contextId, accessExpiresAt },
    });
    expect(sentTo('/accounts')).toMatchObject({ body: input, signed: { browserKey } });
    expect(Object.keys((sentTo('/accounts') as unknown as { body: object }).body)).toEqual(
      Object.keys(input)
    );
    expect(await storedSession()).toMatchObject({ browserKey });
  });

  it.each([
    ['a wrong username', { ...input, username: 'ana-souza' }],
    ['a short envelope', { ...input, encryptedEnvelope: 'short' }],
    ['an e-mail in the open', { ...input, email: 'ana@example.com' }],
    ['no gender', { ...input, gender: undefined }],
  ])('refuses %s before the API', async (_what, data) => {
    const response = await signup((await signedEntry(SIGNUP, data)).request);
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      message: expect.stringMatching(/.+/),
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('shows on its field that the e-mail is taken, and sets no cookie', async () => {
    signOut();
    mockBackend({
      'POST /accounts': () => {
        const errors = [{ field: 'email', rule: 'database.unique', message: 'taken' }];
        throw backendError(422, { message: 'x', code: 'E_VALIDATION_ERROR', errors });
      },
    });
    const response = await signup((await signedEntry(SIGNUP, input)).request);
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      fieldErrors: { email: 'Este e-mail já está em uso.' },
    });
    expect(cookieWrites).toEqual([]);
  });
});

describe('POST /api/auth/logout', () => {
  it('ends the session on the API and removes it from the browser', async () => {
    mockBackend({ 'DELETE /auth/logout': () => null });

    const response = await logout(await signedRequest(LOGOUT));

    await expect(response.json()).resolves.toEqual({ data: { confirmed: true } });
    expect(sentTo('/auth/logout')).toMatchObject({
      method: 'DELETE',
      body: { fid: SESSION.fid },
      signed: { browserKey: SESSION.browserKey },
      headers: {
        'x-missionapp-browser-binding': SESSION.proofDigest,
        'x-missionapp-context': SESSION.contextId,
      },
    });
    expect(sessionCookieNames()).toEqual([]);
  });

  it('works after the access ended', async () => {
    signInLapsed();
    mockBackend({ 'DELETE /auth/logout': () => null });
    const response = await logout(await signedRequest(LOGOUT, { session: LAPSED }));
    expect(response.status).toBe(200);
    expect(sessionCookieNames()).toEqual([]);
  });

  it('leaves alone a session that another tab opened', async () => {
    const response = await logout(await signedRequest(LOGOUT, { session: LAPSED }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_CONTEXT_CHANGED' });
    expect(cookieWrites).toEqual([]);
  });

  it('waits a second and a half for the API at most', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockImplementation(
      (_path, { signal }: { signal?: AbortSignal } = {}) =>
        new Promise((_resolve, reject) =>
          signal?.addEventListener('abort', () => reject(signal.reason as Error))
        )
    );
    const start = performance.now();
    const response = await logout(await signedRequest(LOGOUT));
    const waited = performance.now() - start;

    await expect(response.json()).resolves.toEqual({ data: { confirmed: false } });
    expect(sessionCookieNames()).toEqual([]);
    expect(waited).toBeGreaterThan(1_400);
    expect(waited).toBeLessThan(2_500);
    consoleError.mockRestore();
  });

  it('still clears the browser when the API does not confirm, and says so', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockRejectedValue(new TypeError('fetch failed'));
    const response = await logout(await signedRequest(LOGOUT));
    await expect(response.json()).resolves.toEqual({ data: { confirmed: false } });
    expect(sessionCookieNames()).toEqual([]);
    consoleError.mockRestore();
  });
});

describe('POST /api/auth/end-sessions', () => {
  const END = '/api/auth/end-sessions';

  it('ends every session and removes this one from the browser', async () => {
    mockBackend({ 'DELETE /auth/sessions': () => null });
    const response = await endSessions(await signedRequest(END));
    await expect(response.json()).resolves.toEqual({
      data: { message: 'Todas as sessões foram encerradas.' },
    });
    expect(sentTo('/auth/sessions')).toMatchObject({
      session: { contextId: SESSION.contextId },
      signed: { browserKey: SESSION.browserKey },
    });
    expect(sessionCookieNames()).toEqual([]);
  });

  it('needs a valid access and keeps the cookies when the API refuses', async () => {
    mockBackend({
      'DELETE /auth/sessions': () => {
        throw backendError(503, { message: 'down', code: 'E_AUTHORITY_UNAVAILABLE' });
      },
    });
    expect((await endSessions(await signedRequest(END))).status).toBe(503);
    expect(cookieWrites).toEqual([]);

    signInLapsed();
    const late = await endSessions(await signedRequest(END, { session: LAPSED }));
    expect(late.status).toBe(401);
    await expect(late.json()).resolves.toMatchObject({ code: 'E_ACCESS_EXPIRED' });
  });
});

describe('cookies copied to another browser', () => {
  const thief = testBrowserKey();
  it.each([
    ['sign-out', LOGOUT, logout],
    ['end of every session', '/api/auth/end-sessions', endSessions],
  ])('%s is refused and the victim stays signed in', async (_name, path, route) => {
    const signedByThief = await signedRequest(path, { privateJwk: thief.privateJwk });
    const presentingTheirKey = await signedRequest(path, {
      session: { ...SESSION, browserKey: thief.browserKey },
      privateJwk: thief.privateJwk,
      data: { publicKey: thief.browserJwk },
    });
    const unsigned = await signedRequest(path);
    unsigned.headers.delete('signature');
    for (const request of [signedByThief, presentingTheirKey, unsigned]) {
      const response = await route(request);
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toMatchObject({ code: 'E_INVALID_SIGNATURE' });
    }
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
  });
});
