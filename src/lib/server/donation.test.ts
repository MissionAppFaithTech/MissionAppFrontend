import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backendError,
  mockBackend,
  resetActionHarness,
  signInLapsed,
  signOut,
} from '@/test/actionHarness';
import { loadMyDonationSettings } from './donation';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

beforeEach(() => {
  resetActionHarness();
});

describe('loadMyDonationSettings', () => {
  it('is anonymous without a session, or when the access has just ended', async () => {
    signOut();
    await expect(loadMyDonationSettings()).resolves.toEqual({ kind: 'anonymous' });
    signInLapsed();
    await expect(loadMyDonationSettings()).resolves.toEqual({ kind: 'anonymous' });
  });

  it('loads and maps donation settings when authenticated', async () => {
    mockBackend({
      'GET /missionaries/donation-settings': () => ({
        data: {
          donationSettings: {
            missionaryId: 'm-1',
            donationMessage: 'Obrigado pelo apoio',
            pix: { status: 'ACTIVE', keyType: 'EMAIL', key: 'samuel@missao.org' },
            bankTransfer: {
              status: 'PENDING',
              bankName: null,
              bankNumber: null,
              agency: null,
              accountNumber: null,
              accountType: null,
              holderName: null,
              holderDocument: null,
            },
          },
        },
      }),
    });

    const result = await loadMyDonationSettings();
    expect(result.kind).toBe('ok');
    if (result.kind === 'ok') {
      expect(result.financial).toMatchObject({
        supporterMessage: 'Obrigado pelo apoio',
        pix: { enabled: true, keyType: 'email', key: 'samuel@missao.org' },
        bankTransfer: { enabled: false },
      });
    }
  });

  it('maps 401, 403, other BackendApiError, and unexpected errors', async () => {
    mockBackend({
      'GET /missionaries/donation-settings': () => {
        throw backendError(401, { message: 'Expired' });
      },
    });
    await expect(loadMyDonationSettings()).resolves.toEqual({ kind: 'expired' });

    mockBackend({
      'GET /missionaries/donation-settings': () => {
        throw backendError(403, { message: 'Forbidden' });
      },
    });
    await expect(loadMyDonationSettings()).resolves.toEqual({ kind: 'forbidden' });

    mockBackend({
      'GET /missionaries/donation-settings': () => {
        throw backendError(500, { message: 'Falha interna' });
      },
    });
    await expect(loadMyDonationSettings()).resolves.toEqual({
      kind: 'error',
      message: 'Falha interna',
    });

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockBackend({
      'GET /missionaries/donation-settings': () => {
        throw new Error('ECONNREFUSED');
      },
    });
    await expect(loadMyDonationSettings()).resolves.toEqual({
      kind: 'error',
      message: 'Não foi possível carregar suas configurações de doação.',
    });
    errorSpy.mockRestore();
  });
});
