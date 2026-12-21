import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAccountAction, registerMissionaryAction } from '@/app/actions/account';
import { ApiError } from '@/lib/api/client';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';
import {
  registerAccount,
  registerMissionary,
  toApiBirthDate,
  toApiGender,
  toE164Phone,
} from './account.service';

vi.mock('@/app/actions/account', () => ({
  registerAccountAction: vi.fn(),
  registerMissionaryAction: vi.fn(),
}));

describe('account.service', () => {
  let envelopeHelper: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>> | null = null;

  beforeEach(async () => {
    vi.clearAllMocks();
    envelopeHelper = await mockEnvelopeKeyFetch();
  });

  afterEach(() => {
    envelopeHelper?.restore();
    envelopeHelper = null;
  });

  it('maps UI gender to API gender', () => {
    expect(toApiGender('feminino')).toBe('FEMALE');
    expect(toApiGender('masculino')).toBe('MALE');
    expect(() => toApiGender('')).toThrow('Selecione o gênero');
    expect(() => toApiGender(undefined)).toThrow('Selecione o gênero');
  });

  it('normalizes phone to E.164', () => {
    expect(toE164Phone('+55 11 99999-8888')).toBe('+5511999998888');
    expect(toE164Phone('5511999998888')).toBe('+5511999998888');
  });

  it('turns the DD/MM/AAAA birth date into YYYY-MM-DD', () => {
    expect(toApiBirthDate('25/12/1990')).toBe('1990-12-25');
    expect(toApiBirthDate(' 01/02/2000 ')).toBe('2000-02-01');
    expect(() => toApiBirthDate('1990-12-25')).toThrow('DD/MM/AAAA');
  });

  it('signs up a missionary sealing all confidential PII into encryptedEnvelope before calling the BFF action', async () => {
    const user = { id: '2', fullName: 'João', email: null, role: 'MISSIONARY' };
    vi.mocked(registerMissionaryAction).mockResolvedValue({
      ok: true,
      data: {
        user: user as never,
        missionary: { id: 'mis-1' },
        workAddress: null,
        missionaryAgency: { id: 'a', name: 'JOCUM' },
        faithCommunity: null,
      },
    });
    const payload = {
      fullName: 'João',
      username: 'joao',
      phoneNumber: '+5511999998888',
      gender: 'MALE' as const,
      email: 'joao@example.com',
      password: 'Secret123!',
      passwordConfirmation: 'Secret123!',
      birthDate: '1990-12-25',
      identityType: 'CPF' as const,
      identityDocument: '52998224725',
      missionaryAgencyId: 'a',
    };

    await expect(registerMissionary(payload)).resolves.toEqual({ user });

    expect(registerMissionaryAction).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(registerMissionaryAction).mock.calls[0][0] as Record<string, unknown>;
    // Public fields remain readable by the BFF; confidential fields NEVER appear in plaintext.
    expect(sent).toMatchObject({
      fullName: 'João',
      username: 'joao',
      gender: 'MALE',
      identityType: 'CPF',
      missionaryAgencyId: 'a',
    });
    expect(sent.email).toBeUndefined();
    expect(sent.phoneNumber).toBeUndefined();
    expect(sent.password).toBeUndefined();
    expect(sent.passwordConfirmation).toBeUndefined();
    expect(sent.birthDate).toBeUndefined();
    expect(sent.identityDocument).toBeUndefined();
    expect(typeof sent.encryptedEnvelope).toBe('string');

    const unsealed = await envelopeHelper!.unseal(
      String(sent.encryptedEnvelope),
      'account.missionary_signup'
    );
    expect(unsealed).toEqual({
      email: 'joao@example.com',
      phoneNumber: '+5511999998888',
      password: 'Secret123!',
      passwordConfirmation: 'Secret123!',
      birthDate: '1990-12-25',
      identityDocument: '52998224725',
    });
  });

  it('registers a supporter account sealing email, phone and password into encryptedEnvelope', async () => {
    vi.mocked(registerAccountAction).mockResolvedValue({
      ok: true,
      data: { user: { id: '1', fullName: 'Ana', email: null } as never },
    });

    const result = await registerAccount({
      fullName: 'Ana',
      username: 'ana',
      phoneNumber: '+5511999998888',
      gender: 'FEMALE',
      email: 'ana@example.com',
      password: 'Senha@123',
      passwordConfirmation: 'Senha@123',
    });

    expect(result.user.id).toBe('1');
    const sent = vi.mocked(registerAccountAction).mock.calls[0][0] as Record<string, unknown>;
    expect(sent.fullName).toBe('Ana');
    expect(sent.username).toBe('ana');
    expect(sent.gender).toBe('FEMALE');
    expect(sent.email).toBeUndefined();
    expect(sent.phoneNumber).toBeUndefined();
    expect(sent.password).toBeUndefined();
    expect(sent.passwordConfirmation).toBeUndefined();

    const unsealed = await envelopeHelper!.unseal(String(sent.encryptedEnvelope), 'account.signup');
    expect(unsealed).toEqual({
      email: 'ana@example.com',
      phoneNumber: '+5511999998888',
      password: 'Senha@123',
      passwordConfirmation: 'Senha@123',
    });
  });

  it('passes on the pt-BR message and field errors the action built from the backend code', async () => {
    vi.mocked(registerAccountAction).mockResolvedValue({
      ok: false,
      status: 422,
      message: 'Este e-mail já está em uso',
      fieldErrors: { email: 'Este e-mail já está em uso' },
      code: 'E_VALIDATION_ERROR',
    });

    const failure = registerAccount({
      fullName: 'Ana',
      username: 'ana',
      phoneNumber: '+5511999998888',
      gender: 'FEMALE',
      email: 'ana@example.com',
      password: 'Senha@123',
      passwordConfirmation: 'Senha@123',
    });
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({
      fieldErrors: { email: 'Este e-mail já está em uso' },
    });

    await expect(
      registerAccount({
        fullName: 'Ana',
        username: 'ana',
        phoneNumber: '+5511999998888',
        gender: 'FEMALE',
        email: 'ana@example.com',
        password: 'Senha@123',
        passwordConfirmation: 'Senha@123',
      })
    ).rejects.toThrow('Este e-mail já está em uso');
  });
});
