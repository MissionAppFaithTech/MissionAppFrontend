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

  it('validates Pix keys strictly by type (including CPF/CNPJ módulo 11)', () => {
    expect(issuesOf({ ...disabled, pixEnabled: true, pixKey: '   ' })).toEqual({
      pixKey: 'Informe a chave Pix quando o método Pix estiver ativado.',
    });
    expect(issuesOf({ ...disabled, pixEnabled: true, pixKey: 'ana@missao.org' })).toEqual({});
    expect(
      issuesOf({ ...disabled, pixEnabled: true, pixKeyType: 'cpf', pixKey: '111.111.111-11' })
    ).toHaveProperty('pixKey');
    expect(
      issuesOf({ ...disabled, pixEnabled: true, pixKeyType: 'cpf', pixKey: '123.456.789-09' })
    ).toEqual({});
    expect(
      issuesOf({
        ...disabled,
        pixEnabled: true,
        pixKeyType: 'cnpj',
        pixKey: '12.345.678/0001-95',
      })
    ).toEqual({});
    expect(
      issuesOf({ ...disabled, pixEnabled: true, pixKeyType: 'phone', pixKey: '11999999999' })
    ).toHaveProperty('pixKey');
    expect(
      issuesOf({
        ...disabled,
        pixEnabled: true,
        pixKeyType: 'phone',
        pixKey: '+55 (11) 99999-9999',
      })
    ).toEqual({});
  });

  it('requires every bank detail including 3-digit bankNumber and valid CPF/CNPJ', () => {
    const missing = issuesOf({ ...disabled, bankEnabled: true });
    expect(Object.keys(missing).sort()).toEqual([
      'account',
      'agency',
      'bankName',
      'bankNumber',
      'holderDocument',
      'holderName',
    ]);

    expect(
      issuesOf({
        ...disabled,
        bankEnabled: true,
        bankName: 'Banco do Brasil',
        bankNumber: '01',
        agency: '1234',
        account: '56789-0',
        holderName: 'Ana Souza',
        holderDocument: '12345678900',
      })
    ).toEqual({
      bankNumber: 'O código do banco deve ter exatamente 3 dígitos (COMPE).',
      holderDocument: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.',
    });
  });

  it('accepts a complete valid bank account', () => {
    expect(
      issuesOf({
        ...disabled,
        bankEnabled: true,
        bankName: 'Banco do Brasil',
        bankNumber: '001',
        agency: '1234-5',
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
