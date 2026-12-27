import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { BackendApiError } from '@/lib/api/backend';
import { publicBackendFetch } from './public';

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => {
    throw new Error('public reads must not touch cookies');
  }),
  headers: vi.fn(() => {
    throw new Error('public reads must not touch request headers');
  }),
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('publicBackendFetch', () => {
  let fetchSpy: MockInstance<typeof fetch>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.stubEnv('API_URL', 'http://api.test');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('calls the API anonymously and returns the JSON body', async () => {
    vi.stubEnv('BFF_SHARED_SECRET', '');
    fetchSpy.mockResolvedValue(json({ data: { ok: true } }));

    await expect(publicBackendFetch('/public/missionaries/ana')).resolves.toEqual({
      data: { ok: true },
    });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('http://api.test/api/v1/public/missionaries/ana');
    const headers = init?.headers as Record<string, string>;
    expect(headers).not.toHaveProperty('Authorization');
    expect(headers).not.toHaveProperty('x-missionapp-bff-secret');
  });

  it('marks the read as shared by every visitor, without a client IP (backend ADR-0047)', async () => {
    vi.stubEnv('BFF_SHARED_SECRET', 'segredo');
    fetchSpy.mockResolvedValue(json({ data: {} }));

    await publicBackendFetch('/public/missionaries/ana');

    const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['x-missionapp-bff-secret']).toBe('segredo');
    expect(headers['x-missionapp-shared-read']).toBe('1');
    expect(headers).not.toHaveProperty('x-missionapp-client-ip');
  });

  it('throws a BackendApiError with the status and body', async () => {
    fetchSpy.mockResolvedValue(json({ message: 'Not found', code: 'E_NOT_FOUND' }, 404));

    const error = await publicBackendFetch('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackendApiError);
    expect(error).toMatchObject({
      status: 404,
      message: 'Not found',
      body: { code: 'E_NOT_FOUND' },
    });
  });

  it('reports a non-JSON failure by its status', async () => {
    fetchSpy.mockResolvedValue(new Response('Bad gateway', { status: 502 }));

    await expect(publicBackendFetch('/x')).rejects.toMatchObject({
      status: 502,
      message: 'Erro na API (502)',
      body: 'Bad gateway',
    });
  });

  it('reads a body without a content type as text', async () => {
    fetchSpy.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(publicBackendFetch('/x')).resolves.toBe('');
  });

  it('reports a JSON failure without a message by its status', async () => {
    fetchSpy
      .mockResolvedValueOnce(json({ errors: [] }, 500))
      .mockResolvedValueOnce(json(null, 503));

    await expect(publicBackendFetch('/x')).rejects.toMatchObject({
      status: 500,
      message: 'Erro na API (500)',
    });
    await expect(publicBackendFetch('/x')).rejects.toMatchObject({
      status: 503,
      message: 'Erro na API (503)',
    });
  });
});
