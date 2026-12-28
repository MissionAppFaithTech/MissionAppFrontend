import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { bffErrorResponse, readJsonBody, withSession } from '@/lib/api/bff';
import {
  LAPSED,
  ON_SESSION,
  backendError,
  backendMock,
  cookieWrites,
  pageRequest,
  resetActionHarness,
} from '@/test/actionHarness';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const TAG = 'test/tag';
const FALLBACK = 'Falha genérica';
const SESSION_EXPIRED = 'Sua sessão expirou. Entre novamente para continuar.';

beforeEach(() => {
  resetActionHarness();
});

describe('readJsonBody', () => {
  it('reports zod validation messages in Portuguese', async () => {
    const result = await readJsonBody(
      new Request('http://x', { method: 'POST', body: JSON.stringify({ name: 'a' }) }),
      z.object({ name: z.string().min(3) }),
      'Dados inválidos'
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const body = await result.response.json();
      expect(body.fieldErrors.name).toMatch(/pequeno|caracteres/i);
    }
  });
});

describe('bffErrorResponse', () => {
  it('keeps the backend status and normalizes Vine field errors', async () => {
    const error = new backendMock.BackendApiError('Validation failure', 422, {
      errors: [{ field: 'username', message: 'too long', rule: 'maxLength', meta: { max: 32 } }],
    });

    const response = bffErrorResponse(error, FALLBACK, TAG);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      message: 'Use no máximo 32 caracteres.',
      fieldErrors: { username: 'Use no máximo 32 caracteres.' },
    });
  });

  it('maps the plain-text 401 body to the pt-BR session message', async () => {
    const response = bffErrorResponse(backendError(401, 'Unauthorized access'), FALLBACK, TAG);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ message: SESSION_EXPIRED });
  });

  it('answers 502 with the fallback for non-backend errors and logs the tag', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const boom = new TypeError('fetch failed');

    const response = bffErrorResponse(boom, FALLBACK, TAG);

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ message: FALLBACK });
    expect(consoleError).toHaveBeenCalledWith(`[${TAG}]`, boom);
  });
});

describe('readJsonBody', () => {
  const schema = z.object({
    name: z.string().trim().min(1, 'Nome obrigatório').max(5, 'Nome longo'),
    age: z.number().int().optional(),
    address: z.object({ city: z.string().min(1, 'Cidade obrigatória') }).optional(),
  });

  const request = (body: string) =>
    new Request('http://localhost/api/test', { method: 'POST', body });

  it('returns the parsed (trimmed) data on success', async () => {
    const result = await readJsonBody(
      request(JSON.stringify({ name: '  Ana ' })),
      schema,
      'Inválido'
    );
    expect(result).toEqual({ ok: true, data: { name: 'Ana' } });
  });

  it('answers 400 when the body is not valid JSON', async () => {
    const result = await readJsonBody(request('{not json'), schema, 'Inválido');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(400);
    await expect(result.response.json()).resolves.toEqual({ message: 'JSON inválido' });
  });

  it('answers 422 with the first message per top-level field', async () => {
    const result = await readJsonBody(
      request(JSON.stringify({ name: '', age: 1.5, address: { city: '' } })),
      schema,
      'Dados inválidos'
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    const body = await result.response.json();
    expect(body.message).toBe('Dados inválidos');
    expect(body.fieldErrors.name).toBe('Nome obrigatório');
    expect(body.fieldErrors.address).toBe('Cidade obrigatória');
    expect(typeof body.fieldErrors.age).toBe('string');
    expect(Object.keys(body.fieldErrors).sort()).toEqual(['address', 'age', 'name']);
  });

  it('answers 422 with empty fieldErrors when the root itself is invalid', async () => {
    const result = await readJsonBody(request('null'), schema, 'Dados inválidos');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.response.status).toBe(422);
    await expect(result.response.json()).resolves.toEqual({
      message: 'Dados inválidos',
      fieldErrors: {},
    });
  });
});

describe('withSession', () => {
  const okHandler = () => vi.fn(async () => NextResponse.json({ ok: true }));

  it("runs the handler with the page's session, privately and without writing cookies", async () => {
    const handler = okHandler();

    const response = await withSession(pageRequest(), TAG, FALLBACK, handler);

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(handler).toHaveBeenCalledExactlyOnceWith(ON_SESSION);
    expect(cookieWrites).toEqual([]);
  });

  it('answers 409 to a page opened with another session', async () => {
    const handler = okHandler();

    const response = await withSession(
      pageRequest('/', {}, LAPSED.contextId),
      TAG,
      FALLBACK,
      handler
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      message: 'A conta mudou em outra aba. Reabra a página.',
      code: 'E_CONTEXT_CHANGED',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('refuses a change that did not come from a page of this site', async () => {
    const handler = okHandler();
    const request = pageRequest('/', { method: 'POST' });
    request.headers.set('origin', 'https://evil.example');

    const response = await withSession(request, TAG, FALLBACK, handler);

    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('never repeats the handler nor ends the session after a refusal', async () => {
    const handler = vi.fn(async () => {
      throw backendError(401, { code: 'E_SESSION_ENDED' });
    });

    const response = await withSession(pageRequest(), TAG, FALLBACK, handler);

    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('answers 502 with the fallback message for unexpected handler errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await withSession(pageRequest(), TAG, FALLBACK, async () => {
      throw new TypeError('boom');
    });

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ message: FALLBACK });
    expect(consoleError).toHaveBeenCalledWith(`[${TAG}]`, expect.any(TypeError));
    consoleError.mockRestore();
  });

  it('rethrows Next.js prerender hanging promise rejections instead of turning them into 502', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const prerenderAbort = Object.assign(new Error('During prerendering, cookies() rejects'), {
      digest: 'HANGING_PROMISE_REJECTION',
    });
    vi.mocked(cookies).mockRejectedValueOnce(prerenderAbort);

    await expect(withSession(pageRequest(), TAG, FALLBACK, okHandler())).rejects.toBe(
      prerenderAbort
    );
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
