import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchSealedRead } from '@/lib/crypto/sealedClient';
import type { BackendDonationSettings } from '@/types/backend';
import { useDonationSettingsSensitive } from './useDonationSettingsSensitive';

vi.mock('@/lib/crypto/sealedClient', () => ({
  fetchSealedRead: vi.fn(),
}));

const baseMeta: BackendDonationSettings = {
  missionaryId: 'm-1',
  revision: 7,
  donationMessage: 'Ore por nós',
  pix: { status: 'ACTIVE', keyType: 'EMAIL', key: null },
  bankTransfer: {
    status: 'ACTIVE',
    bankName: 'Nubank',
    bankNumber: '260',
    agency: null,
    accountNumber: null,
    accountType: 'CHECKING',
    holderName: null,
    holderDocument: null,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useDonationSettingsSensitive', () => {
  it('stays idle without fetching when disabled', () => {
    const { result } = renderHook(() => useDonationSettingsSensitive(false));
    expect(result.current.loading).toBe(false);
    expect(result.current.settings).toBeNull();
    expect(result.current.error).toBeNull();
    expect(fetchSealedRead).not.toHaveBeenCalled();
  });

  it('merges redacted metadata with decrypted confidential fields and supports reload', async () => {
    vi.mocked(fetchSealedRead).mockResolvedValue({
      outer: { donationSettings: baseMeta },
      confidential: {
        pixKey: 'samuel@missao.org',
        agency: '0001',
        accountNumber: '12345-6',
        holderName: 'Samuel Mendonça',
        holderDocument: '12345678909',
      },
    });

    const { result } = renderHook(() => useDonationSettingsSensitive(true));
    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.settings?.revision).toBe(7);
    expect(result.current.settings?.financial).toMatchObject({
      supporterMessage: 'Ore por nós',
      pix: { enabled: true, keyType: 'email', key: 'samuel@missao.org' },
      bankTransfer: {
        enabled: true,
        agency: '0001',
        account: '12345-6',
        holderName: 'Samuel Mendonça',
        holderDocument: '12345678909',
      },
    });

    act(() => {
      result.current.reload();
    });
    await waitFor(() => expect(fetchSealedRead).toHaveBeenCalledTimes(2));
  });

  it('reports an error when donationSettings metadata is missing', async () => {
    vi.mocked(fetchSealedRead).mockResolvedValue({
      outer: {},
      confidential: {
        pixKey: null,
        agency: null,
        accountNumber: null,
        holderName: null,
        holderDocument: null,
      },
    });

    const { result } = renderHook(() => useDonationSettingsSensitive(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.settings).toBeNull();
    expect(result.current.error).toBe('Resposta financeira inválida do servidor.');
  });

  it('uses fallback message for non-Error rejections and ignores aborted requests', async () => {
    vi.mocked(fetchSealedRead).mockRejectedValueOnce('network');

    const { result } = renderHook(() => useDonationSettingsSensitive(true));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('Não foi possível carregar suas configurações financeiras.');

    let rejectPending!: (err: unknown) => void;
    vi.mocked(fetchSealedRead).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectPending = reject;
        })
    );

    const { unmount } = renderHook(() => useDonationSettingsSensitive(true));
    unmount();
    rejectPending(new Error('aborted'));
  });
});
