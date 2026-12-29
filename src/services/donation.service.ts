import type { ActionResult } from '@/lib/api/actionResult';
import { asResult } from '@/lib/api/callAction';
import { callSealed } from '@/lib/api/signedCall';
import type { FinancialSettingsFormData } from '@/schemas/financial.schema';
import type {
  BackendBankAccountType,
  BackendDonationSettings,
  BackendPixKeyType,
  BackendPublicDonation,
} from '@/types/backend';
import type {
  BankAccountType,
  BankTransferConfigData,
  FinancialConfigData,
  PixConfigData,
  PixKeyType,
} from '@/types/profile';

const PIX_FROM_BACKEND: Record<BackendPixKeyType, PixKeyType> = {
  CPF: 'cpf',
  CNPJ: 'cnpj',
  EMAIL: 'email',
  PHONE: 'phone',
  RANDOM: 'random',
};

const PIX_TO_BACKEND: Record<PixKeyType, BackendPixKeyType> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  email: 'EMAIL',
  phone: 'PHONE',
  random: 'RANDOM',
};

const ACCOUNT_FROM_BACKEND: Record<BackendBankAccountType, BankAccountType> = {
  CHECKING: 'corrente',
  SAVINGS: 'poupanca',
  PAYMENT: 'pagamento',
};

const ACCOUNT_TO_BACKEND: Record<BankAccountType, BackendBankAccountType> = {
  corrente: 'CHECKING',
  poupanca: 'SAVINGS',
  pagamento: 'PAYMENT',
};

export type UpdateDonationSettingsBackendPayload = {
  currentPassword?: string;
  donationMessage?: string | null;
  pix?: { keyType: BackendPixKeyType; key: string } | null;
  bankTransfer?: {
    bankName: string;
    bankNumber: string;
    agency: string;
    accountNumber: string;
    accountType: BackendBankAccountType;
    holderName: string;
    holderDocument: string;
  } | null;
};

export const EMPTY_FINANCIAL_CONFIG: FinancialConfigData = {
  supporterMessage: '',
  pix: { enabled: false, keyType: 'email', key: '' },
  bankTransfer: {
    enabled: false,
    bankName: '',
    bankNumber: '',
    agency: '',
    account: '',
    accountType: 'corrente',
    holderName: '',
    holderDocument: '',
  },
};

/** Converte `GET /missionaries/donation-settings` para o estado único de domínio do frontend. */
export function mapDonationSettings(dto: BackendDonationSettings): FinancialConfigData {
  // O status retornado pelo backend (`ACTIVE` | `PENDING`) é autoritativo inclusive
  // em respostas Zero-Trust BFF onde `key`/`agency`/`accountNumber` vêm redigidos.
  const pixActive = dto.pix.status === 'ACTIVE';
  const bankActive = dto.bankTransfer.status === 'ACTIVE';

  return {
    supporterMessage: dto.donationMessage ?? '',
    pix: {
      enabled: pixActive,
      keyType: dto.pix.keyType ? PIX_FROM_BACKEND[dto.pix.keyType] : 'email',
      key: dto.pix.key ?? '',
    },
    bankTransfer: {
      enabled: bankActive,
      bankName: dto.bankTransfer.bankName ?? '',
      bankNumber: dto.bankTransfer.bankNumber ?? '',
      agency: dto.bankTransfer.agency ?? '',
      account: dto.bankTransfer.accountNumber ?? '',
      accountType: dto.bankTransfer.accountType
        ? ACCOUNT_FROM_BACKEND[dto.bankTransfer.accountType]
        : 'corrente',
      holderName: dto.bankTransfer.holderName ?? '',
      holderDocument: dto.bankTransfer.holderDocument ?? '',
    },
  };
}

/** Converte `GET /public/missionaries/:username/donation` para o modal de doação. */
export function mapPublicDonation(dto: BackendPublicDonation): FinancialConfigData {
  return {
    supporterMessage: dto.donationMessage ?? '',
    pix: dto.pix
      ? {
          enabled: true,
          keyType: PIX_FROM_BACKEND[dto.pix.keyType],
          key: dto.pix.key,
        }
      : { ...EMPTY_FINANCIAL_CONFIG.pix },
    bankTransfer: dto.bankTransfer
      ? {
          enabled: true,
          bankName: dto.bankTransfer.bankName,
          bankNumber: dto.bankTransfer.bankNumber,
          agency: dto.bankTransfer.agency,
          account: dto.bankTransfer.accountNumber,
          accountType: ACCOUNT_FROM_BACKEND[dto.bankTransfer.accountType],
          holderName: dto.bankTransfer.holderName,
          holderDocument: dto.bankTransfer.holderDocument,
        }
      : { ...EMPTY_FINANCIAL_CONFIG.bankTransfer },
  };
}

/** Fonte única de verdade para status RF 12.1.4 (Ativo vs Pendente). */
export function isPixConfigured(pix: Pick<PixConfigData, 'enabled' | 'key'> | undefined): boolean {
  return Boolean(pix?.enabled && pix.key.trim().length > 0);
}

export function isBankTransferConfigured(
  bank:
    | Pick<
        BankTransferConfigData,
        | 'enabled'
        | 'bankName'
        | 'bankNumber'
        | 'agency'
        | 'account'
        | 'holderName'
        | 'holderDocument'
      >
    | undefined
): boolean {
  return Boolean(
    bank?.enabled &&
    bank.bankName.trim() &&
    bank.bankNumber.trim() &&
    bank.agency.trim() &&
    bank.account.trim() &&
    bank.holderName.trim() &&
    bank.holderDocument.trim()
  );
}

function pixChanged(base: PixConfigData, next: FinancialSettingsFormData): boolean {
  if (base.enabled !== next.pixEnabled) return true;
  if (!next.pixEnabled) return false;
  return base.keyType !== next.pixKeyType || base.key.trim() !== next.pixKey.trim();
}

const onlyDigits = (value: string) => value.replace(/\D/g, '');

function bankTransferChanged(
  base: BankTransferConfigData,
  next: FinancialSettingsFormData
): boolean {
  if (base.enabled !== next.bankEnabled) return true;
  if (!next.bankEnabled) return false;
  return (
    base.bankName.trim() !== next.bankName.trim() ||
    base.bankNumber.trim() !== next.bankNumber.trim() ||
    base.agency.trim() !== next.agency.trim() ||
    base.account.trim() !== next.account.trim() ||
    base.accountType !== next.accountType ||
    base.holderName.trim() !== next.holderName.trim() ||
    onlyDigits(base.holderDocument) !== onlyDigits(next.holderDocument)
  );
}

/**
 * Detecta se a submissão altera chave PIX ou transferência bancária em relação
 * ao estado salvo — usado para só exigir `currentPassword` quando métodos
 * financeiros mudam (editar apenas `supporterMessage` dispensa senha).
 */
export function hasDonationMethodChanged(
  initial: FinancialConfigData | undefined,
  next: FinancialSettingsFormData
): boolean {
  const base = initial ?? EMPTY_FINANCIAL_CONFIG;
  return pixChanged(base.pix, next) || bankTransferChanged(base.bankTransfer, next);
}

function toBackendPix(
  form: FinancialSettingsFormData
): UpdateDonationSettingsBackendPayload['pix'] {
  if (!form.pixEnabled) return null;
  return { keyType: PIX_TO_BACKEND[form.pixKeyType], key: form.pixKey.trim() };
}

function toBackendBankTransfer(
  form: FinancialSettingsFormData
): UpdateDonationSettingsBackendPayload['bankTransfer'] {
  if (!form.bankEnabled) return null;
  return {
    bankName: form.bankName.trim(),
    bankNumber: form.bankNumber.trim(),
    agency: form.agency.trim(),
    accountNumber: form.account.trim(),
    accountType: ACCOUNT_TO_BACKEND[form.accountType],
    holderName: form.holderName.trim(),
    holderDocument: form.holderDocument.trim(),
  };
}

/**
 * Converte dados validados do formulário para o contrato de
 * `PATCH /api/v1/missionaries/donation-settings`: só as seções que mudaram em
 * relação ao estado salvo, e a senha só quando um método muda.
 */
export function toUpdateDonationSettingsPayload(
  form: FinancialSettingsFormData,
  options?: { initial?: FinancialConfigData; currentPassword?: string }
): UpdateDonationSettingsBackendPayload {
  const base = options?.initial ?? EMPTY_FINANCIAL_CONFIG;
  const message = form.supporterMessage.trim();
  const payload: UpdateDonationSettingsBackendPayload = {};

  if (message !== base.supporterMessage.trim()) payload.donationMessage = message || null;
  if (pixChanged(base.pix, form)) payload.pix = toBackendPix(form);
  if (bankTransferChanged(base.bankTransfer, form)) {
    payload.bankTransfer = toBackendBankTransfer(form);
  }
  if (options?.currentPassword && hasDonationMethodChanged(base, form)) {
    payload.currentPassword = options.currentPassword;
  }
  return payload;
}

const BACKEND_FIELD_TO_FORM: Record<string, keyof FinancialSettingsFormData | 'currentPassword'> = {
  donationMessage: 'supporterMessage',
  currentPassword: 'currentPassword',
  'pix.keyType': 'pixKeyType',
  'pix.key': 'pixKey',
  'bankTransfer.bankName': 'bankName',
  'bankTransfer.bankNumber': 'bankNumber',
  'bankTransfer.agency': 'agency',
  'bankTransfer.accountNumber': 'account',
  'bankTransfer.accountType': 'accountType',
  'bankTransfer.holderName': 'holderName',
  'bankTransfer.holderDocument': 'holderDocument',
};

/** Traduz erros 422 aninhados do backend (`pix.key`, `bankTransfer.bankNumber`) para nomes do formulário. */
export function mapDonationFieldErrors(
  fieldErrors: Record<string, string> | undefined
): Record<string, string> {
  if (!fieldErrors) return {};
  const mapped: Record<string, string> = {};
  for (const [key, message] of Object.entries(fieldErrors)) {
    const formField = BACKEND_FIELD_TO_FORM[key] ?? key;
    if (!mapped[formField]) mapped[formField] = message;
  }
  return mapped;
}

export type SavedDonationSettings = { financial: FinancialConfigData; revision: number };

/**
 * Saves what changed, in a request signed by this browser (ADR-0012). The version the form
 * was loaded with is sealed too, so a captured form is worth nothing over newer data. A
 * refusal comes back with the field names of the form.
 */
export async function saveDonationSettings(
  revision: number,
  { donationMessage, ...confidential }: UpdateDonationSettingsBackendPayload
): Promise<ActionResult<SavedDonationSettings>> {
  const form = {
    purpose: 'missionary.donation_settings.update',
    publicFields: donationMessage === undefined ? {} : { donationMessage },
    confidential: { revision, ...confidential },
  };
  const result = await asResult(() =>
    callSealed<SavedDonationSettings>(
      '/api/missionaries/donation-settings',
      form,
      'Não foi possível salvar suas configurações de doação.'
    )
  );
  return result.ok
    ? result
    : { ...result, fieldErrors: mapDonationFieldErrors(result.fieldErrors) };
}

/**
 * Espelha `documentMask` do backend (`***.456.789-**` para CPF,
 * `12.345.678/0001-95` para CNPJ) para que o preview do missionário mostre
 * exatamente o que o apoiador verá no modal público.
 */
export function maskHolderDocument(document: string): string {
  if (document.includes('*')) return document;
  const digits = document.replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return document;
}

/** Rótulo dinâmico correto para o documento exibido ao apoiador (`CPF` vs `CNPJ`). */
export function holderDocumentLabel(document: string): 'CPF' | 'CNPJ' {
  const digits = document.replace(/\D/g, '');
  if (digits.length === 14 || document.includes('/')) return 'CNPJ';
  return 'CPF';
}
