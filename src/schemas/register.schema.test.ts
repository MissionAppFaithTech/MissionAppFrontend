import { describe, it, expect } from 'vitest';
import {
  supporterStep1Schema,
  missionaryStep1Schema,
  missionaryStep2Schema,
  accessCredentialsSchema,
} from './register.schema';
import {
  EMPTY_FAITH_COMMUNITY,
  EMPTY_MISSIONARY_AGENCY,
  SELECT_OTHER,
} from '@/forms/register/options';

const COMPLETE_CHURCH = {
  ...EMPTY_FAITH_COMMUNITY,
  name: 'Igreja Nova',
  country: 'Brasil',
  state: 'RJ',
  city: 'Niterói',
  churchPhone: '+5521987654321',
  pastorName: 'Pr. Ana',
  pastorPhone: '+5521912345678',
};

function messagesOf(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  return Object.fromEntries(
    (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message])
  );
}

describe('register.schema', () => {
  describe('supporterStep1Schema', () => {
    it('accepts valid supporter personal data with email', () => {
      const result = supporterStep1Schema.safeParse({
        fullName: 'Apoiador Teste',
        email: 'apoiador@teste.com',
        confirmEmail: 'apoiador@teste.com',
        birthDate: '15/05/1990',
        gender: 'masculino',
        phone: '+5511987654321',
        faithCommunity: '',
        communityDetails: EMPTY_FAITH_COMMUNITY,
      });

      expect(result.success).toBe(true);
    });

    it('rejects missing or invalid email', () => {
      const missingEmail = supporterStep1Schema.safeParse({
        fullName: 'Apoiador Teste',
        email: '',
        birthDate: '15/05/1990',
        gender: 'masculino',
        phone: '+5511987654321',
        faithCommunity: '',
        communityDetails: EMPTY_FAITH_COMMUNITY,
      });
      expect(missingEmail.success).toBe(false);

      const invalidEmail = supporterStep1Schema.safeParse({
        fullName: 'Apoiador Teste',
        email: 'not-an-email',
        confirmEmail: 'not-an-email',
        birthDate: '15/05/1990',
        gender: 'masculino',
        phone: '+5511987654321',
        faithCommunity: '',
        communityDetails: EMPTY_FAITH_COMMUNITY,
      });
      expect(invalidEmail.success).toBe(false);
    });

    const supporter = {
      fullName: 'Apoiador Teste',
      email: 'apoiador@teste.com',
      confirmEmail: 'apoiador@teste.com',
      birthDate: '15/05/1990',
      gender: 'masculino',
      phone: '+5511987654321',
      faithCommunity: SELECT_OTHER,
      communityDetails: EMPTY_FAITH_COMMUNITY,
    };

    it('asks to complete a new church before moving on', () => {
      expect(messagesOf(supporterStep1Schema.safeParse(supporter))).toEqual({
        faithCommunity: 'Complete o cadastro da igreja',
      });
    });

    it('accepts a new church with every required detail', () => {
      expect(
        supporterStep1Schema.safeParse({ ...supporter, communityDetails: COMPLETE_CHURCH }).success
      ).toBe(true);
    });

    it('rejects a phone with no digits', () => {
      expect(
        messagesOf(
          supporterStep1Schema.safeParse({
            ...supporter,
            phone: '+',
            communityDetails: COMPLETE_CHURCH,
          })
        )
      ).toEqual({ phone: 'Informe um telefone válido' });
    });
  });

  describe('missionaryStep1Schema', () => {
    it('accepts valid missionary personal data with email', () => {
      const result = missionaryStep1Schema.safeParse({
        fullName: 'Missionário Teste',
        email: 'missionario@teste.com',
        confirmEmail: 'missionario@teste.com',
        birthDate: '20/10/1985',
        gender: 'feminino',
        document: '123.456.789-00',
        phone: '+5511987654321',
      });

      expect(result.success).toBe(true);
    });

    it('rejects invalid email', () => {
      const result = missionaryStep1Schema.safeParse({
        fullName: 'Missionário Teste',
        email: 'email-invalido',
        confirmEmail: 'email-invalido',
        birthDate: '20/10/1985',
        gender: 'feminino',
        document: '123.456.789-00',
        phone: '+5511987654321',
      });

      expect(result.success).toBe(false);
    });

    it('rejects a phone with no digits or an invalid number', () => {
      const base = {
        fullName: 'Missionário Teste',
        email: 'missionario@teste.com',
        confirmEmail: 'missionario@teste.com',
        birthDate: '20/10/1985',
        gender: 'feminino',
        document: '123.456.789-00',
      };

      expect(messagesOf(missionaryStep1Schema.safeParse({ ...base, phone: '( ) -' }))).toEqual({
        phone: 'Informe um telefone válido',
      });
      expect(messagesOf(missionaryStep1Schema.safeParse({ ...base, phone: '+55 1' }))).toEqual({
        phone: 'Informe um telefone válido',
      });
    });
  });

  describe.each([
    ['supporter', supporterStep1Schema],
    ['missionary', missionaryStep1Schema],
  ])('e-mail typed twice in the %s step', (_, schema) => {
    const messageFor = (email: string, confirmEmail: string) =>
      messagesOf(schema.safeParse({ email, confirmEmail })).confirmEmail;

    it.each([
      ['ana@missao.org', 'ana@missao.og', 'Os e-mails precisam ser iguais'],
      ['ana@missao.org', '', 'Confirme seu e-mail'],
      ['ana@missao.org', ' Ana@Missao.org ', undefined],
    ])('%s and "%s" → %s, even with the other fields empty', (email, confirmation, message) => {
      expect(messageFor(email, confirmation)).toBe(message);
    });
  });

  describe('accessCredentialsSchema', () => {
    it('accepts valid credentials without requiring email', () => {
      const result = accessCredentialsSchema.safeParse({
        username: 'usuario_valido',
        password: 'Password@123',
        confirmPassword: 'Password@123',
      });

      expect(result.success).toBe(true);
    });

    it('rejects mismatched password and confirmPassword', () => {
      const result = accessCredentialsSchema.safeParse({
        username: 'usuario_valido',
        password: 'Password@123',
        confirmPassword: 'Password@999',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('missionaryStep2Schema', () => {
    it('rejects an incomplete custom agency', () => {
      const result = missionaryStep2Schema.safeParse({
        missionaryAgency: 'other',
        agencyDetails: EMPTY_MISSIONARY_AGENCY,
        missionDescription: 'Atuação no campo',
        faithCommunity: 'community-1',
        communityDetails: EMPTY_FAITH_COMMUNITY,
      });

      expect(result.success).toBe(false);
    });

    it('accepts a completed custom agency and catalog church', () => {
      const result = missionaryStep2Schema.safeParse({
        missionaryAgency: 'other',
        agencyDetails: {
          ...EMPTY_MISSIONARY_AGENCY,
          name: 'Nova Agência',
          country: 'Brasil',
          state: 'SP',
          city: 'Campinas',
          phone: '+5511987654321',
        },
        missionDescription: 'Atuação no campo',
        faithCommunity: 'community-1',
        communityDetails: EMPTY_FAITH_COMMUNITY,
      });

      expect(result.success).toBe(true);
    });

    it('asks to complete a new church chosen by the missionary', () => {
      const result = missionaryStep2Schema.safeParse({
        missionaryAgency: 'agency-1',
        agencyDetails: EMPTY_MISSIONARY_AGENCY,
        missionDescription: 'Atuação no campo',
        faithCommunity: SELECT_OTHER,
        communityDetails: { ...COMPLETE_CHURCH, pastorName: '' },
      });

      expect(messagesOf(result)).toEqual({ faithCommunity: 'Complete o cadastro da igreja' });
    });

    it('accepts a new church with every required detail', () => {
      const result = missionaryStep2Schema.safeParse({
        missionaryAgency: 'agency-1',
        agencyDetails: EMPTY_MISSIONARY_AGENCY,
        missionDescription: 'Atuação no campo',
        faithCommunity: SELECT_OTHER,
        communityDetails: COMPLETE_CHURCH,
      });

      expect(result.success).toBe(true);
    });
  });
});
