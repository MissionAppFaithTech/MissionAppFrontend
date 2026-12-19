import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CepLookupError, lookupCep } from './cep.service';

const fetchMock = vi.fn();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('lookupCep', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('queries the BFF with only the CEP digits and normalizes the address', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: {
          zipCode: '01310100',
          address1: '  Avenida Paulista ',
          city: ' São Paulo ',
          state: ' SP ',
          country: ' Brasil ',
        },
      })
    );

    await expect(lookupCep('01310-100')).resolves.toEqual({
      zipCode: '01310-100',
      address1: 'Avenida Paulista',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/cep?cep=01310100',
      expect.objectContaining({ method: 'GET', cache: 'no-store' })
    );
  });

  it('fills the missing zip code, street and country with sensible defaults', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: { city: 'Curitiba', state: 'PR' } }));

    await expect(lookupCep('80010000')).resolves.toEqual({
      zipCode: '80010-000',
      address1: '',
      city: 'Curitiba',
      state: 'PR',
      country: 'Brasil',
    });
  });

  it('surfaces the backend message and status on failure', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: 'CEP não encontrado' }, 404));

    const error = await lookupCep('00000000').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CepLookupError);
    expect(error).toMatchObject({
      name: 'CepLookupError',
      message: 'CEP não encontrado',
      status: 404,
    });
  });

  it('uses a generic message when the failure has no readable body', async () => {
    fetchMock.mockResolvedValue(new Response('gateway down', { status: 503 }));

    await expect(lookupCep('01310100')).rejects.toMatchObject({
      message: 'Não foi possível buscar o CEP',
      status: 503,
    });
  });

  it('uses a generic message when the error body has no message', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'boom' }, 500));

    await expect(lookupCep('01310100')).rejects.toMatchObject({
      message: 'Não foi possível buscar o CEP',
      status: 500,
    });
  });

  it.each([
    ['no data envelope', { city: 'São Paulo', state: 'SP' }],
    ['a missing city', { data: { state: 'SP' } }],
    ['a missing state', { data: { city: 'São Paulo' } }],
    ['a null body', null],
  ])('rejects a successful response with %s as invalid', async (_label, body) => {
    fetchMock.mockResolvedValue(jsonResponse(body));

    await expect(lookupCep('01310100')).rejects.toMatchObject({
      message: 'Resposta de CEP inválida',
      status: 502,
    });
  });
});
