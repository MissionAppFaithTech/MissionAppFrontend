import { beforeEach, describe, expect, it, vi } from 'vitest';
import { proofDigest } from '@/lib/session/proof';
import { readSession } from '@/lib/session/readSession';
import { sessionKeys } from '@/lib/session/sealedSession';
import {
  CONTEXT,
  LAPSED,
  ON_SESSION,
  SESSION,
  backendError,
  backendMock,
  cookieWrites,
  headersMock,
  issuedSession,
  mockBackend,
  resetActionHarness,
  sessionCookieNames,
  signInLapsed,
  setCookie,
  signOut,
} from '@/test/actionHarness';
import {
  endAllSessionsAction,
  loginAction,
  logoutAction,
  requestPasswordResetAction,
  resetPasswordAction,
} from './auth';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const user = { id: 'usr-1', fullName: 'Ana', email: null, role: 'MISSIONARY' };
const SEALED_ENVELOPE = 'jwe.sealed.envelope.payload.0123456789abcdef';

beforeEach(() => {
  resetActionHarness();
});

/** The session in the browser's jar, opened as the next request would. */
async function storedSession() {
  const { cookies } = await headersMock.headers().then((sent) => ({ cookies: sent.get('cookie') }));
  const reading = await readSession(cookies ?? '', sessionKeys);
  return reading.kind === 'session' ? reading.session : reading.kind;
}

describe('loginAction', () => {
  it('stores the session sealed, bound to this browser, and returns only the user', async () => {
    signOut();
    const issued = issuedSession();
    mockBackend({ 'POST /auth/login': () => ({ data: { user, ...issued } }) });

    const result = await loginAction({ encryptedEnvelope: SEALED_ENVELOPE });

    expect(result).toEqual({ ok: true, data: { user } });
    const [, sent] = backendMock.backendFetch.mock.calls[0];
    const binding = (sent as { headers: Record<string, string> }).headers[
      'x-missionapp-browser-binding'
    ];
    expect(sent).toMatchObject({
      method: 'POST',
      body: { encryptedEnvelope: SEALED_ENVELOPE },
    });
    expect(await storedSession()).toMatchObject({
      contextId: issued.session.contextId,
      accessToken: issued.accessToken,
      proofDigest: binding,
    });
    // The proof itself is only in its own cookie: the API and the page see a digest.
    const proof = cookieWrites.find(({ value }) => proofDigest(value) === binding)?.value;
    expect(proof).toBeDefined();
    expect(JSON.stringify([result, sent])).not.toContain(proof);
    expect(JSON.stringify(cookieWrites)).not.toContain(issued.refreshToken);
    // There was no other session to end.
    expect(backendMock.backendFetch).toHaveBeenCalledTimes(1);
  });

  it('takes the place of the session the browser had and ends it', async () => {
    setCookie('__Host-ma-device', 'this-browser');
    const issued = issuedSession({ role: 'ADMIN' });
    mockBackend({
      'POST /auth/login': () => ({ data: { user, ...issued } }),
      'DELETE /auth/logout': () => null,
    });

    await loginAction({ encryptedEnvelope: SEALED_ENVELOPE });

    expect(await storedSession()).toMatchObject({
      contextId: issued.session.contextId,
      role: 'ADMIN',
    });
    // The cookie that only names the browser is none of this code's business.
    expect(cookieWrites.map(({ name }) => name)).not.toContain('__Host-ma-device');
    expect(backendMock.backendFetch).toHaveBeenLastCalledWith(
      '/auth/logout',
      expect.objectContaining({ body: { fid: SESSION.fid } })
    );
  });

  it('stores nothing when the answer is incomplete', async () => {
    signOut();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({ 'POST /auth/login': () => ({ data: { user, accessToken: 'acc' } }) });

    const result = await loginAction({ encryptedEnvelope: SEALED_ENVELOPE });

    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(cookieWrites).toEqual([]);
    vi.mocked(console.error).mockRestore();
  });

  it('rejects plaintext login/password without calling the backend (Zero-Trust BFF)', async () => {
    const result = await loginAction({
      login: 'ana@example.com',
      password: 'Secret123!',
    } as unknown as Parameters<typeof loginAction>[0]);

    expect(result).toMatchObject({ ok: false, status: 422, message: 'Dados de login inválidos' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('maps wrong credentials to pt-BR and sets no cookie', async () => {
    signOut();
    mockBackend({
      'POST /auth/login': () => {
        throw backendError(400, {
          message: 'Invalid user credentials',
          code: 'E_INVALID_CREDENTIALS',
        });
      },
    });

    const result = await loginAction({ encryptedEnvelope: SEALED_ENVELOPE });

    expect(result).toMatchObject({ ok: false, status: 400, code: 'E_INVALID_CREDENTIALS' });
    expect(result.ok === false && result.message).not.toBe('Invalid user credentials');
    expect(cookieWrites).toEqual([]);
  });

  it('answers 502 with the fallback when the backend is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(loginAction({ encryptedEnvelope: SEALED_ENVELOPE })).resolves.toEqual({
      ok: false,
      status: 502,
      message: 'Não foi possível conectar ao servidor de autenticação',
    });
    vi.mocked(console.error).mockRestore();
  });
});

describe('logoutAction', () => {
  const LOGOUT = (session: typeof SESSION) => ({
    method: 'DELETE',
    body: { fid: session.fid },
    headers: {
      'x-missionapp-browser-binding': session.proofDigest,
      'x-missionapp-context': session.contextId,
    },
  });

  it('ends the session on the API and removes it from the browser', async () => {
    mockBackend({ 'DELETE /auth/logout': () => null });

    await expect(logoutAction(CONTEXT)).resolves.toEqual({
      ok: true,
      data: { message: 'Você saiu da sua conta.' },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/auth/logout', LOGOUT(SESSION));
    expect(sessionCookieNames()).toEqual([]);
  });

  it('works after the access ended', async () => {
    signInLapsed();
    mockBackend({ 'DELETE /auth/logout': () => null });

    await expect(logoutAction(LAPSED.contextId)).resolves.toMatchObject({ ok: true });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/auth/logout', LOGOUT(LAPSED));
    expect(sessionCookieNames()).toEqual([]);
  });

  it('leaves alone a session that another tab opened', async () => {
    await expect(logoutAction(LAPSED.contextId)).resolves.toMatchObject({
      ok: false,
      status: 409,
      code: 'E_CONTEXT_CHANGED',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
  });

  it('still clears the browser when the API fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(logoutAction(CONTEXT)).resolves.toMatchObject({ ok: true });
    expect(sessionCookieNames()).toEqual([]);
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('has nothing to do for a visitor', async () => {
    signOut();

    await expect(logoutAction(null)).resolves.toMatchObject({ ok: true });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
  });
});

describe('requestPasswordResetAction', () => {
  const SENT =
    'Se o e-mail estiver cadastrado, você receberá as instruções para redefinir a senha.';

  it('forwards the opaque envelope and returns the backend message', async () => {
    mockBackend({ 'POST /auth/forgot-password': () => ({ message: 'Enviado.' }) });

    await expect(
      requestPasswordResetAction({ encryptedEnvelope: SEALED_ENVELOPE })
    ).resolves.toEqual({
      ok: true,
      data: { message: 'Enviado.' },
    });
  });

  it('uses the generic message when the backend answers without a body', async () => {
    mockBackend({ 'POST /auth/forgot-password': () => null });

    await expect(
      requestPasswordResetAction({ encryptedEnvelope: SEALED_ENVELOPE })
    ).resolves.toEqual({
      ok: true,
      data: { message: SENT },
    });
  });

  it('never reveals accounts when the backend is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockRejectedValue(new TypeError('fetch failed'));

    await expect(
      requestPasswordResetAction({ encryptedEnvelope: SEALED_ENVELOPE })
    ).resolves.toEqual({
      ok: true,
      data: { message: SENT },
    });
    vi.mocked(console.error).mockRestore();
  });

  it('reports backend errors such as the rate limit', async () => {
    mockBackend({
      'POST /auth/forgot-password': () => {
        throw backendError(429, { message: 'Too many requests', code: 'E_TOO_MANY_REQUESTS' });
      },
    });

    await expect(
      requestPasswordResetAction({ encryptedEnvelope: SEALED_ENVELOPE })
    ).resolves.toMatchObject({
      ok: false,
      status: 429,
    });
  });

  it('rejects plaintext login or invalid envelope', async () => {
    await expect(
      requestPasswordResetAction({ login: 'ana@example.com' } as unknown as Parameters<
        typeof requestPasswordResetAction
      >[0])
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      message: 'Informe um e-mail válido',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});

describe('resetPasswordAction', () => {
  const input = { encryptedEnvelope: SEALED_ENVELOPE };

  it('forwards the opaque envelope and returns the backend message', async () => {
    mockBackend({ 'PATCH /auth/reset-password': () => ({ message: 'Pronto.' }) });

    await expect(resetPasswordAction(input)).resolves.toEqual({
      ok: true,
      data: { message: 'Pronto.' },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/auth/reset-password', {
      method: 'PATCH',
      body: input,
      headers: {},
    });
  });

  it('rejects plaintext token and password at the BFF boundary', async () => {
    const result = await resetPasswordAction({
      token: 'tok',
      password: 'NovaSenha1!',
      passwordConfirmation: 'NovaSenha1!',
    } as unknown as Parameters<typeof resetPasswordAction>[0]);

    expect(result).toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados inválidos para redefinição de senha',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('maps backend field errors to the form field names', async () => {
    mockBackend({
      'PATCH /auth/reset-password': () => {
        throw backendError(422, {
          message: 'Validation failure',
          code: 'E_VALIDATION_ERROR',
          errors: [
            { field: 'newPassword', rule: 'minLength', message: 'too short' },
            { field: 'token', rule: 'required', message: 'required' },
          ],
        });
      },
    });

    const result = await resetPasswordAction(input);

    expect(result).toMatchObject({ ok: false, status: 422 });
    expect(Object.keys(result.ok === false ? (result.fieldErrors ?? {}) : {})).toEqual([
      'password',
      'token',
    ]);
  });

  it('confirms with the default message when the backend sends none', async () => {
    mockBackend({ 'PATCH /auth/reset-password': () => null });

    await expect(resetPasswordAction(input)).resolves.toEqual({
      ok: true,
      data: { message: 'Senha redefinida com sucesso.' },
    });
  });

  it('keeps a 422 without field errors as a form-level error', async () => {
    mockBackend({
      'PATCH /auth/reset-password': () => {
        throw backendError(422, { message: 'Link já utilizado', code: 'E_VALIDATION_ERROR' });
      },
    });

    await expect(resetPasswordAction(input)).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: {},
    });
  });

  it('maps an invalid token error', async () => {
    mockBackend({
      'PATCH /auth/reset-password': () => {
        throw backendError(400, { message: 'Invalid token', code: 'E_INVALID_TOKEN' });
      },
    });

    await expect(resetPasswordAction(input)).resolves.toMatchObject({ ok: false, status: 400 });
  });
});

describe('endAllSessionsAction', () => {
  it('ends every session on the backend and clears the auth cookies', async () => {
    mockBackend({ 'DELETE /auth/sessions': () => null });

    await expect(endAllSessionsAction(CONTEXT)).resolves.toEqual({
      ok: true,
      data: { message: 'Todas as sessões foram encerradas.' },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/auth/sessions', {
      method: 'DELETE',
      session: ON_SESSION,
    });
    expect(sessionCookieNames()).toEqual([]);
  });

  it('keeps the cookies when the backend fails', async () => {
    mockBackend({
      'DELETE /auth/sessions': () => {
        throw backendError(500, { message: 'boom' });
      },
    });

    await expect(endAllSessionsAction(CONTEXT)).resolves.toMatchObject({ ok: false, status: 500 });
    expect(cookieWrites).toEqual([]);
  });

  it('answers 401 without a session', async () => {
    signOut();

    await expect(endAllSessionsAction(CONTEXT)).resolves.toMatchObject({ ok: false, status: 401 });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
