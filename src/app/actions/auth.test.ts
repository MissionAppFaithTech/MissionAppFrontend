import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError, backendMock, mockBackend, resetActionHarness } from '@/test/actionHarness';
import { requestPasswordResetAction, resetPasswordAction } from './auth';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const SEALED_ENVELOPE = 'jwe.sealed.envelope.payload.0123456789abcdef';

beforeEach(() => {
  resetActionHarness();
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
