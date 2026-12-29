import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerMissionaryAction } from '@/app/actions/account';
import { enterSigned } from '@/lib/session/enter';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';
import {
  registerAccount,
  registerMissionary,
  toApiBirthDate,
  toApiGender,
  toE164Phone,
} from './account.service';

vi.mock('@/app/actions/account', () => ({
  registerMissionaryAction: vi.fn(),
}));

vi.mock('@/lib/session/enter', () => ({ enterSigned: vi.fn() }));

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
    vi.mocked(registerMissionaryAction).mockResolvedValue({
      ok: true,
      data: { next: 'await_approval' },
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

    await expect(registerMissionary(payload)).resolves.toEqual({
      next: 'await_approval',
    });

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

  it('signs up a supporter with a signature, and seals everything confidential', async () => {
    const user = { id: '1', fullName: 'Ana', email: null } as never;
    vi.mocked(enterSigned).mockResolvedValue({ user });
    const confidential = {
      email: 'ana@example.com',
      phoneNumber: '+5511999998888',
      password: 'Senha@123',
      passwordConfirmation: 'Senha@123',
    };
    const publicFields = { fullName: 'Ana', username: 'ana', gender: 'FEMALE' as const };

    await expect(registerAccount({ ...publicFields, ...confidential })).resolves.toEqual({ user });

    expect(enterSigned).toHaveBeenCalledExactlyOnceWith({
      path: '/api/auth/signup',
      purpose: 'account.signup',
      publicFields,
      confidential,
      fallbackMessage: expect.any(String),
    });
  });
});
