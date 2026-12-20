import { z } from 'zod';
import { isValidCnpj, isValidCpf, isValidCpfOrCnpj } from '@/lib/validation/brazilianDocument';

const PIX_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIX_PHONE_REGEX = /^\+[1-9]\d{1,14}$/;
const PIX_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BANK_NUMBER_REGEX = /^\d{3}$/;
const AGENCY_REGEX = /^\d{1,5}(-[\dxX])?$/;
const ACCOUNT_REGEX = /^\d{1,20}-?[\dxX]$/;

function validatePixKeyByType(
  keyType: 'cpf' | 'cnpj' | 'email' | 'phone' | 'random',
  rawKey: string
): string | null {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return 'Informe a chave Pix quando o método Pix estiver ativado.';
  }

  switch (keyType) {
    case 'cpf':
      return isValidCpf(trimmed) ? null : 'Informe um CPF válido (11 dígitos) para a chave Pix.';
    case 'cnpj':
      return isValidCnpj(trimmed) ? null : 'Informe um CNPJ válido (14 dígitos) para a chave Pix.';
    case 'email':
      return PIX_EMAIL_REGEX.test(trimmed) && trimmed.length <= 77
        ? null
        : 'Informe um e-mail válido de até 77 caracteres para a chave Pix.';
    case 'phone': {
      const normalized = trimmed.replace(/[\s()-]/g, '');
      return PIX_PHONE_REGEX.test(normalized)
        ? null
        : 'Informe o telefone no formato internacional (ex.: +5511912345678).';
    }
    case 'random':
      return PIX_UUID_REGEX.test(trimmed)
        ? null
        : 'Informe a chave aleatória no formato UUID válido.';
  }
}

export const financialSettingsSchema = z
  .object({
    pixEnabled: z.boolean(),
    pixKeyType: z.enum(['cpf', 'cnpj', 'email', 'phone', 'random']),
    pixKey: z.string(),
    bankEnabled: z.boolean(),
    bankName: z.string(),
    bankNumber: z.string(),
    agency: z.string(),
    account: z.string(),
    accountType: z.enum(['corrente', 'poupanca', 'pagamento']),
    holderName: z.string(),
    holderDocument: z.string(),
    supporterMessage: z.string().max(500, 'A mensagem não pode ultrapassar 500 caracteres'),
  })
  .superRefine((data, ctx) => {
    if (data.pixEnabled) {
      const pixError = validatePixKeyByType(data.pixKeyType, data.pixKey);
      if (pixError) {
        ctx.addIssue({ code: 'custom', path: ['pixKey'], message: pixError });
      }
    }

    if (data.bankEnabled) {
      const bankName = data.bankName.trim();
      const bankNumber = data.bankNumber.trim();
      const agency = data.agency.trim();
      const account = data.account.trim();
      const holderName = data.holderName.trim();
      const holderDocument = data.holderDocument.trim();

      if (!bankName) {
        ctx.addIssue({
          code: 'custom',
          path: ['bankName'],
          message: 'Informe o nome da instituição bancária.',
        });
      } else if (bankName.length > 120) {
        ctx.addIssue({
          code: 'custom',
          path: ['bankName'],
          message: 'O nome do banco pode ter no máximo 120 caracteres.',
        });
      }

      if (!bankNumber) {
        ctx.addIssue({
          code: 'custom',
          path: ['bankNumber'],
          message: 'Informe o código do banco com 3 dígitos (ex.: 001).',
        });
      } else if (!BANK_NUMBER_REGEX.test(bankNumber)) {
        ctx.addIssue({
          code: 'custom',
          path: ['bankNumber'],
          message: 'O código do banco deve ter exatamente 3 dígitos (COMPE).',
        });
      }

      if (!agency) {
        ctx.addIssue({
          code: 'custom',
          path: ['agency'],
          message: 'Informe a agência bancária.',
        });
      } else if (!AGENCY_REGEX.test(agency)) {
        ctx.addIssue({
          code: 'custom',
          path: ['agency'],
          message: 'Informe uma agência válida (ex.: 1234 ou 1234-5).',
        });
      }

      if (!account) {
        ctx.addIssue({
          code: 'custom',
          path: ['account'],
          message: 'Informe o número da conta com dígito.',
        });
      } else if (!ACCOUNT_REGEX.test(account)) {
        ctx.addIssue({
          code: 'custom',
          path: ['account'],
          message: 'Informe uma conta válida com dígito verificador (ex.: 12345-6).',
        });
      }

      if (!holderName) {
        ctx.addIssue({
          code: 'custom',
          path: ['holderName'],
          message: 'Informe o nome do titular da conta.',
        });
      } else if (holderName.length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['holderName'],
          message: 'O nome do titular deve ter ao menos 2 caracteres.',
        });
      }

      if (!holderDocument) {
        ctx.addIssue({
          code: 'custom',
          path: ['holderDocument'],
          message: 'Informe o CPF ou CNPJ do titular da conta.',
        });
      } else if (!isValidCpfOrCnpj(holderDocument)) {
        ctx.addIssue({
          code: 'custom',
          path: ['holderDocument'],
          message: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.',
        });
      }
    }
  });

export type FinancialSettingsFormData = z.infer<typeof financialSettingsSchema>;
