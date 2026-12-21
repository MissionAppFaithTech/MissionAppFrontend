import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSealedRead } from '@/lib/crypto/sealedClient';
import { useOwnerSensitivePii, type OwnerSensitivePii } from './useOwnerSensitivePii';

vi.mock('@/lib/crypto/sealedClient', () => ({
  fetchSealedRead: vi.fn(),
}));

const piiFixture: OwnerSensitivePii = {
  email: 'samuel@privado.test',
  phoneNumber: '+5511999998888',
  birthDate: '1990-05-12',
  identityDocument: '12345678909',
  zip: '01310-100',
  district: 'Bela Vista',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useOwnerSensitivePii', () => {
  it('stays idle without fetching when disabled', () => {
    const { result } = renderHook(() => useOwnerSensitivePii(false));
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
    expect(fetchSealedRead).not.toHaveBeenCalled();
  });

  it('loads confidential owner PII and supports reload', async () => {
    vi.mocked(fetchSealedRead).mockResolvedValue({
      outer: {},
      confidential: piiFixture,
    });

    const { result } = renderHook(() => useOwnerSensitivePii(true));
    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.data).toEqual(piiFixture);

    act(() => {
      result.current.reload();
    });
    await waitFor(() => expect(fetchSealedRead).toHaveBeenCalledTimes(2));
  });

  it('surfaces Error messages, falls back on non-Error rejections, and ignores aborts', async () => {
    vi.mocked(fetchSealedRead).mockRejectedValueOnce(new Error('Falha específica'));
    const first = renderHook(() => useOwnerSensitivePii(true));
    await waitFor(() => expect(first.result.current.loading).toBe(false));
    expect(first.result.current.error).toBe('Falha específica');
    expect(first.result.current.data).toBeNull();

    vi.mocked(fetchSealedRead).mockRejectedValueOnce('unknown');
    const second = renderHook(() => useOwnerSensitivePii(true));
    await waitFor(() => expect(second.result.current.loading).toBe(false));
    expect(second.result.current.error).toBe(
      'Não foi possível carregar os dados confidenciais da conta.'
    );

    let rejectPending!: (err: unknown) => void;
    vi.mocked(fetchSealedRead).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectPending = reject;
        })
    );
    const third = renderHook(() => useOwnerSensitivePii(true));
    third.unmount();
    rejectPending(new Error('aborted'));
  });
});
