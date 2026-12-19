import { describe, expect, it } from 'vitest';
import { financialSettingsSchema, type FinancialSettingsFormData } from './financial.schema';

const disabled: FinancialSettingsFormData = {
  pixEnabled: false,
  pixKeyType: 'email',
  pixKey: '',
  bankEnabled: false,
  bankName: '',
  bankNumber: '',
  agency: '',
  account: '',
  accountType: 'corrente',
  holderName: '',
  holderDocument: '',
  supporterMessage: '',
};

function issuesOf(data: FinancialSettingsFormData) {
  const result = financialSettingsSchema.safeParse(data);
  if (result.success) return {};
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message])
  );
}

describe('financialSettingsSchema', () => {
  it('accepts empty details while both methods are off', () => {
    expect(financialSettingsSchema.safeParse(disabled).success).toBe(true);
  });

  it('asks for the Pix key once Pix is on', () => {
    expect(issuesOf({ ...disabled, pixEnabled: true, pixKey: '   ' })).toEqual({
      pixKey: 'Informe a chave Pix quando o método Pix estiver ativado.',
    });
    expect(issuesOf({ ...disabled, pixEnabled: true, pixKey: 'ana@missao.org' })).toEqual({});
  });

  it('asks for every bank detail once the bank transfer is on', () => {
    expect(issuesOf({ ...disabled, bankEnabled: true })).toEqual({
      bankName: 'Informe o nome da instituição bancária.',
      agency: 'Informe a agência bancária.',
      account: 'Informe o número da conta com dígito.',
      holderName: 'Informe o nome do titular da conta.',
      holderDocument: 'Informe o CPF ou CNPJ do titular da conta.',
    });
  });

  it('accepts a complete bank account', () => {
    expect(
      issuesOf({
        ...disabled,
        bankEnabled: true,
        bankName: 'Banco do Brasil',
        agency: '1234',
        account: '56789-0',
        holderName: 'Ana Souza',
        holderDocument: '123.456.789-09',
      })
    ).toEqual({});
  });

  it('limits the message to supporters to 500 characters', () => {
    expect(issuesOf({ ...disabled, supporterMessage: 'a'.repeat(501) })).toEqual({
      supporterMessage: 'A mensagem não pode ultrapassar 500 caracteres',
    });
    expect(issuesOf({ ...disabled, supporterMessage: 'a'.repeat(500) })).toEqual({});
  });
});
