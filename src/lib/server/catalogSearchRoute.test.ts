import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/catalogSearch', () => ({ searchCatalogCached: vi.fn() }));

import { BackendApiError } from '@/lib/api/backend';
import { searchCatalogCached } from '@/lib/server/catalogSearch';
import { catalogSearchRoute } from './catalogSearchRoute';

const GET = catalogSearchRoute('missionaryAgencies', 'Não foi possível buscar as agências');

function search(query: string, ip: string | null = '10.0.0.1') {
  return GET(
    new Request(`http://localhost/api/missionary-agencies${query}`, {
      headers: ip ? { 'x-forwarded-for': `${ip}, 10.9.9.9` } : {},
    })
  );
}

describe('catalogSearchRoute', () => {
  beforeEach(() => {
    vi.mocked(searchCatalogCached).mockReset();
    vi.mocked(searchCatalogCached).mockResolvedValue({
      items: [{ id: 'a-1', name: 'Missão Ágape' }],
      hasMore: true,
    });
  });

  it('searches the normalized term with the default page size', async () => {
    const response = await search('?search=%20%20MISS%C3%95ES%20%20%20S%C3%A3o%20');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      data: [{ id: 'a-1', name: 'Missão Ágape' }],
      meta: { hasMore: true },
    });
    expect(searchCatalogCached).toHaveBeenCalledWith('missionaryAgencies', 'missoes sao', 10);
  });

  it.each([
    ['', 'no term'],
    ['?search=a', 'one letter'],
    ['?search=%20%C3%A1%20', 'one letter with accent and spaces'],
  ])('answers an empty page without calling the backend (%s: %s)', async (query) => {
    const response = await search(query);

    await expect(response.json()).resolves.toEqual({ data: [], meta: { hasMore: false } });
    expect(searchCatalogCached).not.toHaveBeenCalled();
  });

  it('cuts very long terms to 100 characters', async () => {
    await search(`?search=${'a'.repeat(300)}`);

    expect(searchCatalogCached).toHaveBeenCalledWith('missionaryAgencies', 'a'.repeat(100), 10);
  });

  it.each([
    ['1', 1],
    ['5', 5],
    ['20', 20],
    ['50', 20],
    ['0', 10],
    ['-3', 10],
    ['2.5', 10],
    ['abc', 10],
  ])('reads limit=%s as a page of %d', async (limit, expected) => {
    await search(`?search=jocum&limit=${limit}`);

    expect(searchCatalogCached).toHaveBeenCalledWith('missionaryAgencies', 'jocum', expected);
  });

  it('does not limit visitors in this server: the whole church may share one IP', async () => {
    for (let index = 0; index < 60; index += 1) {
      expect((await search('?search=jo')).status).toBe(200);
    }
  });

  it('passes on the wait when the API limits the search', async () => {
    vi.mocked(searchCatalogCached).mockRejectedValue(
      new BackendApiError('Aguarde', 429, {
        message: 'Aguarde',
        code: 'E_TOO_MANY_REQUESTS',
        meta: { retryAfterSeconds: 3 },
      })
    );

    const response = await search('?search=jo');

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('3');
    await expect(response.json()).resolves.toMatchObject({
      code: 'E_TOO_MANY_REQUESTS',
      retryAfterSeconds: 3,
    });
  });

  it('maps backend failures to the BFF error envelope', async () => {
    vi.mocked(searchCatalogCached).mockRejectedValue(
      new BackendApiError('Too many requests', 429, { message: 'Too many requests' })
    );

    const response = await search('?search=jocum');

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toMatchObject({
      message: 'Muitas tentativas em pouco tempo. Aguarde um minuto e tente novamente.',
    });
  });

  it('answers 502 with the pt-BR fallback on a network failure and logs it by route', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(searchCatalogCached).mockRejectedValue(new TypeError('fetch failed'));

    const response = await search('?search=jocum');

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      message: 'Não foi possível buscar as agências',
    });
    expect(consoleError).toHaveBeenCalledWith(
      '[api/missionaryAgencies GET]',
      expect.any(TypeError)
    );
    consoleError.mockRestore();
  });
});
