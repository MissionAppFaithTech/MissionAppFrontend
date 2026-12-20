import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError, backendMock, mockBackend, resetActionHarness } from '@/test/actionHarness';
import { GET } from './route';

vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

beforeEach(() => {
  resetActionHarness();
});

describe('GET /api/public/missionaries/[username]/donation', () => {
  it('retorna doação pública mapeada com Cache-Control no-store, private', async () => {
    mockBackend({
      'GET /public/missionaries/samuel_m/donation': () => ({
        data: {
          donation: {
            donationMessage: 'Ore por nós',
            pix: { keyType: 'EMAIL', key: 'samuel@missao.org' },
            bankTransfer: null,
          },
        },
      }),
    });

    const res = await GET(
      new Request('http://localhost/api/public/missionaries/samuel_m/donation'),
      {
        params: Promise.resolve({ username: 'Samuel_M' }),
      }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store, private');
    const body = await res.json();
    expect(body.data.donation).toMatchObject({
      supporterMessage: 'Ore por nós',
      pix: { enabled: true, keyType: 'email', key: 'samuel@missao.org' },
      bankTransfer: { enabled: false },
    });
  });

  it('rejeita username inválido com 404 sem chamar o backend e propaga 404 real', async () => {
    const invalid = await GET(
      new Request('http://localhost/api/public/missionaries/bad!/donation'),
      {
        params: Promise.resolve({ username: '../etc' }),
      }
    );
    expect(invalid.status).toBe(404);
    expect(invalid.headers.get('cache-control')).toBe('no-store, private');
    expect(backendMock.backendFetch).not.toHaveBeenCalled();

    mockBackend({
      'GET /public/missionaries/inexistente/donation': () => {
        throw backendError(404, {
          code: 'E_MISSIONARY_PROFILE_NOT_FOUND',
          message: 'Não encontrado',
        });
      },
    });
    const missing = await GET(
      new Request('http://localhost/api/public/missionaries/inexistente/donation'),
      { params: Promise.resolve({ username: 'inexistente' }) }
    );
    expect(missing.status).toBe(404);
  });
});
