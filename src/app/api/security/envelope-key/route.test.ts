import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError, mockBackend, resetActionHarness } from '@/test/actionHarness';
import { GET } from './route';

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return { ...actual, connection: vi.fn().mockResolvedValue(undefined) };
});
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

beforeEach(() => {
  resetActionHarness();
});

describe('GET /api/security/envelope-key', () => {
  it('returns the backend envelope key with public 300s caching', async () => {
    const payload = {
      data: {
        envelopeKey: {
          kid: 'env-v1',
          alg: 'RSA-OAEP-256',
          enc: 'A256GCM',
          jwk: { kty: 'RSA', n: 'abc', e: 'AQAB' },
          spkiSha256: 'sha256-pin',
        },
      },
    };
    mockBackend({ 'GET /security/envelope-key': () => payload });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=300');
    await expect(res.json()).resolves.toEqual(payload);
  });

  it('propagates BackendApiError and maps unexpected failures to 502 with no-store', async () => {
    mockBackend({
      'GET /security/envelope-key': () => {
        throw backendError(503, { message: 'Serviço indisponível' });
      },
    });

    const apiErr = await GET();
    expect(apiErr.status).toBe(503);
    expect(apiErr.headers.get('cache-control')).toBe('no-store');
    await expect(apiErr.json()).resolves.toMatchObject({ message: 'Serviço indisponível' });

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockBackend({
      'GET /security/envelope-key': () => {
        throw new Error('socket hang up');
      },
    });

    const netErr = await GET();
    expect(netErr.status).toBe(502);
    expect(netErr.headers.get('cache-control')).toBe('no-store');
    await expect(netErr.json()).resolves.toEqual({
      message: 'Não foi possível obter a chave de criptografia.',
    });
    errorSpy.mockRestore();
  });
});
