import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCepAddress, cepLookupHelper, useCepAutofill } from './useCepAutofill';
import { lookupCep } from '@/services/cep.service';

vi.mock('@/services/cep.service', () => ({
  lookupCep: vi.fn(),
}));

const mockedLookup = vi.mocked(lookupCep);

describe('cepLookupHelper', () => {
  it('explains the idle, found and missing states', () => {
    expect(cepLookupHelper('idle')).toMatch(/8 dígitos/i);
    expect(cepLookupHelper('found')).toMatch(/preenchido/i);
    expect(cepLookupHelper('notFound')).toMatch(/não encontrado/i);
  });

  it('announces the lookup in progress and the generic failure', () => {
    expect(cepLookupHelper('checking')).toBe('Buscando endereço…');
    expect(cepLookupHelper('error')).toBe('Não foi possível buscar o CEP');
  });

  it('prefers an explicit error message over the status copy', () => {
    expect(cepLookupHelper('found', 'CEP obrigatório')).toBe('CEP obrigatório');
  });
});

describe('useCepAutofill', () => {
  beforeEach(() => {
    mockedLookup.mockReset();
  });

  it('looks up a complete CEP and forwards the address', async () => {
    const onAddress = vi.fn();
    mockedLookup.mockResolvedValue({
      zipCode: '01310-100',
      address1: 'Avenida Paulista',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil',
    });

    const { result, rerender } = renderHook(
      ({ zipCode }) => useCepAutofill({ zipCode, onAddress }),
      { initialProps: { zipCode: '01310' } }
    );

    expect(result.current.status).toBe('idle');
    rerender({ zipCode: '01310-100' });

    await waitFor(() => expect(result.current.status).toBe('found'));
    expect(onAddress).toHaveBeenCalledWith(
      expect.objectContaining({ city: 'São Paulo', state: 'SP' })
    );
  });

  it('fills the address fields through applyCepAddress', () => {
    const setValue = vi.fn();
    applyCepAddress(setValue, {
      zipCode: '01310-100',
      address1: 'Avenida Paulista',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil',
    });

    expect(setValue).toHaveBeenCalledWith('city', 'São Paulo', expect.any(Object));
    expect(setValue).toHaveBeenCalledWith('address1', 'Avenida Paulista', expect.any(Object));
  });

  it('returns to idle when the CEP is cleared and keeps the result while editing', async () => {
    const onAddress = vi.fn();
    mockedLookup.mockResolvedValue({
      zipCode: '01310-100',
      address1: 'Avenida Paulista',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil',
    });

    const { result, rerender } = renderHook(
      ({ zipCode }) => useCepAutofill({ zipCode, onAddress }),
      { initialProps: { zipCode: '01310-100' } }
    );

    await waitFor(() => expect(result.current.status).toBe('found'));

    rerender({ zipCode: '01310-10' });
    expect(result.current.status).toBe('found');

    rerender({ zipCode: '' });
    expect(result.current.status).toBe('idle');

    rerender({ zipCode: '01' });
    expect(result.current.status).toBe('idle');
  });

  it('can be triggered manually', async () => {
    const onAddress = vi.fn();
    mockedLookup.mockResolvedValue({
      zipCode: '80010-000',
      address1: '',
      city: 'Curitiba',
      state: 'PR',
      country: 'Brasil',
    });

    const { result } = renderHook(() =>
      useCepAutofill({ zipCode: '80010000', enabled: false, onAddress })
    );

    await act(async () => {
      await result.current.search();
    });

    await waitFor(() => expect(onAddress).toHaveBeenCalled());
  });

  it('reports a CEP the lookup could not find', async () => {
    mockedLookup.mockRejectedValue(new Error('CEP não encontrado'));

    const { result } = renderHook(() =>
      useCepAutofill({ zipCode: '00000-000', onAddress: vi.fn() })
    );

    await waitFor(() => expect(result.current.status).toBe('notFound'));
    expect(result.current.message).toBe('CEP não encontrado');
  });

  it('reports any other lookup failure as a generic error and allows a retry', async () => {
    const onAddress = vi.fn();
    mockedLookup.mockRejectedValueOnce('network down').mockResolvedValueOnce({
      zipCode: '01310-100',
      address1: 'Avenida Paulista',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil',
    });

    const { result } = renderHook(() => useCepAutofill({ zipCode: '01310-100', onAddress }));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.message).toBe('Não foi possível buscar o CEP');

    await act(async () => {
      await result.current.search();
    });

    expect(result.current.status).toBe('found');
    expect(onAddress).toHaveBeenCalledTimes(1);
  });

  it('does not look the same CEP up twice', async () => {
    mockedLookup.mockResolvedValue({
      zipCode: '01310-100',
      address1: '',
      city: 'São Paulo',
      state: 'SP',
      country: 'Brasil',
    });

    const { result } = renderHook(() =>
      useCepAutofill({ zipCode: '01310-100', onAddress: vi.fn() })
    );

    await waitFor(() => expect(result.current.status).toBe('found'));
    await act(async () => {
      await result.current.search();
    });

    expect(mockedLookup).toHaveBeenCalledTimes(1);
  });

  it('ignores an incomplete CEP on a manual search', async () => {
    const { result } = renderHook(() => useCepAutofill({ zipCode: '0131', onAddress: vi.fn() }));

    await act(async () => {
      await result.current.search();
    });

    expect(mockedLookup).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });

  it('discards the answer of a lookup superseded by a newer CEP', async () => {
    const onAddress = vi.fn();
    let resolveFirst: (value: Awaited<ReturnType<typeof lookupCep>>) => void = () => {};
    mockedLookup
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({
        zipCode: '80010-000',
        address1: '',
        city: 'Curitiba',
        state: 'PR',
        country: 'Brasil',
      });

    const { result, rerender } = renderHook(
      ({ zipCode }) => useCepAutofill({ zipCode, onAddress }),
      { initialProps: { zipCode: '01310-100' } }
    );

    await waitFor(() => expect(result.current.status).toBe('checking'));
    rerender({ zipCode: '80010-000' });
    await waitFor(() => expect(result.current.status).toBe('found'));

    await act(async () => {
      resolveFirst({
        zipCode: '01310-100',
        address1: 'Avenida Paulista',
        city: 'São Paulo',
        state: 'SP',
        country: 'Brasil',
      });
    });

    expect(onAddress).toHaveBeenCalledTimes(1);
    expect(onAddress).toHaveBeenCalledWith(expect.objectContaining({ city: 'Curitiba' }));
  });

  it('discards the failure of a lookup superseded by a newer CEP', async () => {
    let rejectFirst: (reason: unknown) => void = () => {};
    mockedLookup
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          })
      )
      .mockResolvedValueOnce({
        zipCode: '80010-000',
        address1: '',
        city: 'Curitiba',
        state: 'PR',
        country: 'Brasil',
      });

    const { result, rerender } = renderHook(
      ({ zipCode }) => useCepAutofill({ zipCode, onAddress: vi.fn() }),
      { initialProps: { zipCode: '01310-100' } }
    );

    await waitFor(() => expect(result.current.status).toBe('checking'));
    rerender({ zipCode: '80010-000' });
    await waitFor(() => expect(result.current.status).toBe('found'));

    await act(async () => {
      rejectFirst(new Error('CEP não encontrado'));
    });

    expect(result.current.status).toBe('found');
  });
});
