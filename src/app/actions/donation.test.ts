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

const SEALED_ENVELOPE = 'jwe.sealed.donation.envelope.0123456789abcdef';

const savedDto = {
  missionaryId: '019a0000-0000-7000-8000-000000000001',
  revision: 4,
  donationMessage: 'Obrigado por apoiar!',
  pix: { status: 'ACTIVE', keyType: 'EMAIL', key: null },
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
  it('envia PATCH autenticado com envelope selado e devolve FinancialConfigData mapeado', async () => {
    mockBackend({
      'PATCH /missionaries/donation-settings': () => ({ data: { donationSettings: savedDto } }),
      'GET /account/profile': () => ({ data: { user: { username: 'samuel_m' } } }),
    });

    const result = await updateDonationSettingsAction({
      revision: 3,
      donationMessage: 'Obrigado por apoiar!',
      encryptedEnvelope: SEALED_ENVELOPE,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.financial.supporterMessage).toBe('Obrigado por apoiar!');
      expect(result.data.financial.pix.enabled).toBe(true);
      expect(result.data.revision).toBe(4);
    }
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/missionaries/donation-settings', {
      method: 'PATCH',
      accessToken: ACCESS,
      body: {
        revision: 3,
        donationMessage: 'Obrigado por apoiar!',
        encryptedEnvelope: SEALED_ENVELOPE,
      },
    });
  });

  it('rejeita credenciais ou segredos bancários em texto plano no BFF (Zero-Trust)', async () => {
    const leaky = await updateDonationSettingsAction({
      revision: 3,
      currentPassword: 'SenhaForte123!',
      pix: { keyType: 'EMAIL', key: 'doe@missao.org' },
    } as unknown as Parameters<typeof updateDonationSettingsAction>[0]);

    expect(leaky).toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados de doação inválidos.',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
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
      revision: 3,
      encryptedEnvelope: SEALED_ENVELOPE,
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
      revision: 3,
      donationMessage: 'a'.repeat(501),
    });
    expect(invalid).toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { supporterMessage: expect.any(String) },
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();

    setSession();
    const unauth = await updateDonationSettingsAction({ revision: 3, donationMessage: 'Oi' });
    expect(unauth).toMatchObject({ ok: false, status: 401 });
  });
});
