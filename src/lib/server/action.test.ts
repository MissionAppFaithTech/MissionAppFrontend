import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  CONTEXT,
  LAPSED,
  ON_SESSION,
  SESSION,
  backendError,
  backendMock,
  cookieWrites,
  resetActionHarness,
  signIn,
  signInLapsed,
  signInTwice,
  signInWithUnknownKey,
  signOut,
} from '@/test/actionHarness';
import { actionFailure, parseInput, runWithSession } from './action';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

beforeEach(() => {
  resetActionHarness();
});

describe('parseInput', () => {
  const schema = z.object({ name: z.string().min(1, 'Informe o nome'), age: z.number() });

  it('returns the parsed data', () => {
    expect(parseInput(schema, { name: 'Ana', age: 3 }, 'Inválido')).toEqual({
      ok: true,
      data: { name: 'Ana', age: 3 },
    });
  });

  it('answers 422 with the first message of each field', () => {
    const result = parseInput(schema, { name: '' }, 'Dados inválidos');

    expect(result).toMatchObject({ ok: false, status: 422, message: 'Dados inválidos' });
    expect(result.ok === false && result.fieldErrors).toMatchObject({ name: 'Informe o nome' });
    expect(result.ok === false && Object.keys(result.fieldErrors ?? {})).toEqual(['name', 'age']);
  });

  it('rejects input that is not an object', () => {
    expect(parseInput(schema, 'texto', 'Dados inválidos')).toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: {},
    });
  });
});

describe('actionFailure', () => {
  it('maps a backend error to its status and pt-BR copy', () => {
    const failure = actionFailure(
      backendError(429, {
        message: 'Too many requests',
        code: 'E_TOO_MANY_REQUESTS',
        meta: { retryAfterSeconds: 60 },
      }),
      'Falhou',
      'test'
    );

    expect(failure).toMatchObject({ ok: false, status: 429, code: 'E_TOO_MANY_REQUESTS' });
    expect(failure.message).not.toBe('Too many requests');
  });

  it('logs other errors and answers 502 with the fallback', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new TypeError('fetch failed');

    expect(actionFailure(boom, 'Não foi possível salvar', 'actions/test')).toEqual({
      ok: false,
      status: 502,
      message: 'Não foi possível salvar',
    });
    expect(consoleError).toHaveBeenCalledWith('[actions/test]', boom);
    consoleError.mockRestore();
  });
});

describe('runWithSession', () => {
  const run = (contextId: string | null) => {
    const handler = vi.fn(async (session: { accessToken: string }) => session.accessToken);
    return { handler, result: runWithSession(contextId, 't', 'Falhou', handler) };
  };

  it("runs the handler once with the page's session and writes no cookie", async () => {
    const { handler, result } = run(CONTEXT);

    await expect(result).resolves.toEqual({ ok: true, data: SESSION.accessToken });
    expect(handler).toHaveBeenCalledExactlyOnceWith(ON_SESSION);
    expect(cookieWrites).toEqual([]);
  });

  it.each([
    ['nobody is signed in', signOut, CONTEXT, 401, 'E_SESSION_ENDED'],
    ['another account signed in', signIn, LAPSED.contextId, 409, 'E_CONTEXT_CHANGED'],
    ['the page was opened by a visitor', signIn, null, 409, 'E_CONTEXT_CHANGED'],
    ['the access ended', signInLapsed, LAPSED.contextId, 401, 'E_ACCESS_EXPIRED'],
    ['the browser holds two sessions', signInTwice, CONTEXT, 409, 'E_SESSION_CONFLICT'],
  ])('refuses before calling the API when %s', async (_when, prepare, contextId, status, code) => {
    prepare();
    const { handler, result } = run(contextId);

    await expect(result).resolves.toMatchObject({ ok: false, status, code });
    expect(handler).not.toHaveBeenCalled();
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
  });

  it('keeps the session when this server cannot open the cookies', async () => {
    signInWithUnknownKey();
    const { handler, result } = run(CONTEXT);

    await expect(result).resolves.toMatchObject({ status: 503, code: 'E_COOKIE_KEY_UNAVAILABLE' });
    expect(handler).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
  });

  it.each([
    [401, 'E_SESSION_ENDED'],
    [422, 'E_VALIDATION_ERROR'],
  ])('passes on a %i of the API without repeating it or touching cookies', async (status, code) => {
    const handler = vi.fn(async () => {
      throw backendError(status, {
        message: 'Refused',
        code,
        errors: [{ field: 'name', rule: 'required', message: 'The name field must be defined' }],
      });
    });

    const result = await runWithSession(CONTEXT, 't', 'Não foi possível salvar', handler);

    expect(result).toMatchObject({ ok: false, status, code });
    expect(result.ok === false && result.fieldErrors).toHaveProperty('name');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(cookieWrites).toEqual([]);
  });
});
