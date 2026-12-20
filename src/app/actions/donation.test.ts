import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCESS,
  backendError,
  backendMock,
  mockBackend,
  resetActionHarness,
  setSession,
} from '@/test/actionHarness';
import { clearRefreshCache } from '@/lib/api/bff';
import { updateDonationSettingsAction } from './donation';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', () => ({ updateTag: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const savedDto = {
  missionaryId: '019a0000-0000-7000-8000-000000000001',
  donationMessage: 'Obrigado por apoiar!',
  pix: { status: 'ACTIVE', keyType: 'EMAIL', key: 'doe@missao.org' },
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
};

beforeEach(() => {
  resetActionHarness();
  clearRefreshCache();
});

describe('updateDonationSettingsAction', () => {
  it('envia PATCH autenticado e devolve FinancialConfigData mapeado', async () => {
    mockBackend({
      'PATCH /missionaries/donation-settings': () => ({ data: { donationSettings: savedDto } }),
      'GET /account/profile': () => ({ data: { user: { username: 'samuel_m' } } }),
    });

    const result = await updateDonationSettingsAction({
      currentPassword: 'SenhaForte123!',
      donationMessage: 'Obrigado por apoiar!',
      pix: { keyType: 'EMAIL', key: 'doe@missao.org' },
      bankTransfer: null,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.financial.pix).toEqual({
        enabled: true,
        keyType: 'email',
        key: 'doe@missao.org',
      });
    }
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/missionaries/donation-settings', {
      method: 'PATCH',
      accessToken: ACCESS,
      body: {
        currentPassword: 'SenhaForte123!',
        donationMessage: 'Obrigado por apoiar!',
        pix: { keyType: 'EMAIL', key: 'doe@missao.org' },
        bankTransfer: null,
      },
    });
  });

  it('traduz erros 422 aninhados do backend para campos planos do formulário', async () => {
    mockBackend({
      'PATCH /missionaries/donation-settings': () => {
        throw backendError(422, {
          code: 'E_VALIDATION_ERROR',
          message: 'Erro de validação',
          errors: [
            { field: 'pix.key', message: 'CPF inválido para chave Pix.' },
            { field: 'currentPassword', message: 'Senha atual incorreta.' },
          ],
        });
      },
    });

    const result = await updateDonationSettingsAction({
      currentPassword: 'errada',
      pix: { keyType: 'CPF', key: '00000000000' },
    });

    expect(result).toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: {
        pixKey: 'CPF inválido para chave Pix.',
        currentPassword: 'Senha atual incorreta.',
      },
    });
  });

  it('rejeita payload inválido no servidor antes de chamar o backend e exige sessão', async () => {
    const invalid = await updateDonationSettingsAction({
      donationMessage: 'a'.repeat(501),
    });
    expect(invalid).toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { supporterMessage: expect.any(String) },
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();

    setSession();
    const unauth = await updateDonationSettingsAction({ donationMessage: 'Oi' });
    expect(unauth).toMatchObject({ ok: false, status: 401 });
  });
});
