import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { SESSION_EXPIRED_EVENT, bindPageSession } from '@/lib/session/pageSession';
import { authenticatedSession } from '@/test/session';
import { callAction, tryAction } from './callAction';

describe('callAction', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the data of a successful action', async () => {
    await expect(callAction(async () => ({ ok: true, data: { id: 1 } }))).resolves.toEqual({
      id: 1,
    });
  });

  it('throws an ApiError with the message, status, field errors and code', async () => {
    const error = await callAction(async () => ({
      ok: false,
      status: 422,
      message: 'Dados inválidos',
      fieldErrors: { name: 'Informe o nome' },
      code: 'E_VALIDATION_ERROR',
    })).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: 'Dados inválidos',
      status: 422,
      fieldErrors: { name: 'Informe o nome' },
      code: 'E_VALIDATION_ERROR',
    });
  });

  it('defaults to no field errors', async () => {
    await expect(
      callAction(async () => ({ ok: false, status: 500, message: 'Falhou' }))
    ).rejects.toMatchObject({ fieldErrors: {} });
  });

  it('announces an ended session before throwing', async () => {
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);

    await expect(
      callAction(async () => ({
        ok: false,
        status: 401,
        message: 'Sua sessão expirou.',
        code: 'E_SESSION_ENDED',
      }))
    ).rejects.toMatchObject({ status: 401 });
    expect(onExpired).toHaveBeenCalledTimes(1);

    await expect(
      callAction(async () => ({ ok: false, status: 403, message: 'Proibido' }))
    ).rejects.toMatchObject({ status: 403 });
    expect(onExpired).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  });

  it('turns a failed request into a connection error', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      callAction(async () => {
        throw new TypeError('Failed to fetch');
      })
    ).rejects.toMatchObject({
      status: 0,
      message: 'Não foi possível conectar. Verifique sua internet e tente novamente.',
    });
    expect(consoleError).toHaveBeenCalled();
  });

  it("passes on the session of the page, and none on a visitor's page", async () => {
    const run = vi.fn(async (contextId: string | null) => ({ ok: true as const, data: contextId }));

    await expect(callAction(run)).resolves.toBeNull();
    bindPageSession(Promise.resolve(authenticatedSession('SUPPORTER', 'ana')));
    await expect(callAction(run)).resolves.toBe('context-of-ana');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('keeps the session when the access ended while the action was on its way', async () => {
    const onExpired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    const run = vi.fn(async () => ({
      ok: false as const,
      status: 401,
      message: 'Estamos restabelecendo o acesso.',
      code: 'E_ACCESS_EXPIRED',
    }));

    await expect(callAction(run)).rejects.toMatchObject({ code: 'E_ACCESS_EXPIRED' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(onExpired).not.toHaveBeenCalled();
    window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  });
});

describe('tryAction', () => {
  it('returns the success or the failure instead of throwing', async () => {
    const failure = { ok: false, status: 409, message: 'Mudou', code: 'E_STALE' } as const;

    await expect(tryAction(async () => ({ ok: true, data: 1 }))).resolves.toEqual({
      ok: true,
      data: 1,
    });
    await expect(tryAction(async () => failure)).resolves.toMatchObject(failure);
  });
});
