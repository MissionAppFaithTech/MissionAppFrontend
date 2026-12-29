import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { callSealed } from '@/lib/api/signedCall';
import {
  EMPTY_FINANCIAL_CONFIG,
  hasDonationMethodChanged,
  holderDocumentLabel,
  isBankTransferConfigured,
  isPixConfigured,
  mapDonationFieldErrors,
  mapDonationSettings,
  mapPublicDonation,
  maskHolderDocument,
  saveDonationSettings,
  toUpdateDonationSettingsPayload,
} from './donation.service';
import type { FinancialSettingsFormData } from '@/schemas/financial.schema';

vi.mock('@/lib/api/signedCall', () => ({ callSealed: vi.fn() }));

const baseForm: FinancialSettingsFormData = {
  pixEnabled: true,
  pixKeyType: 'cpf',
  pixKey: '123.456.789-09',
  bankEnabled: true,
  bankName: 'Banco do Brasil',
  bankNumber: '001',
  agency: '1234-5',
  account: '12345-6',
  accountType: 'corrente',
  holderName: 'Samuel Missionário',
  holderDocument: '123.456.789-09',
  supporterMessage: 'Obrigado por apoiar!',
};

describe('donation.service', () => {
  it('mapeia GET /missionaries/donation-settings (ativos e pendentes)', () => {
    const mapped = mapDonationSettings({
      missionaryId: 'm-1',
      revision: 0,
      donationMessage: 'Ore por nós',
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
    });

    expect(mapped.supporterMessage).toBe('Ore por nós');
    expect(mapped.pix).toEqual({ enabled: true, keyType: 'email', key: 'doe@missao.org' });
    expect(mapped.bankTransfer.enabled).toBe(false);
    expect(isPixConfigured(mapped.pix)).toBe(true);
    expect(isBankTransferConfigured(mapped.bankTransfer)).toBe(false);
  });

  it('mapeia GET /public/missionaries/:username/donation', () => {
    const mapped = mapPublicDonation({
      donationMessage: 'Apoie a obra',
      pix: null,
      bankTransfer: {
        bankName: 'Itaú',
        bankNumber: '341',
        agency: '4321',
        accountNumber: '98765-4',
        accountType: 'SAVINGS',
        holderName: 'Ana Missionária',
        holderDocument: '***.456.789-**',
      },
    });

    expect(mapped.pix.enabled).toBe(false);
    expect(mapped.bankTransfer).toEqual({
      enabled: true,
      bankName: 'Itaú',
      bankNumber: '341',
      agency: '4321',
      account: '98765-4',
      accountType: 'poupanca',
      holderName: 'Ana Missionária',
      holderDocument: '***.456.789-**',
    });
  });

  it('omite pix/bankTransfer e currentPassword quando apenas supporterMessage muda', () => {
    const initial = mapDonationSettings({
      missionaryId: 'm-1',
      revision: 0,
      donationMessage: 'Antiga',
      pix: { status: 'ACTIVE', keyType: 'CPF', key: '12345678909' },
      bankTransfer: {
        status: 'ACTIVE',
        bankName: 'Banco do Brasil',
        bankNumber: '001',
        agency: '1234-5',
        accountNumber: '12345-6',
        accountType: 'CHECKING',
        holderName: 'Samuel Missionário',
        holderDocument: '12345678909',
      },
    });

    const messageOnlyForm = {
      ...baseForm,
      pixKey: '12345678909',
      holderDocument: '12345678909',
      supporterMessage: 'Nova mensagem',
    };
    expect(hasDonationMethodChanged(initial, messageOnlyForm)).toBe(false);
    expect(toUpdateDonationSettingsPayload(messageOnlyForm, { initial })).toEqual({
      donationMessage: 'Nova mensagem',
    });

    const pixChangedForm = { ...messageOnlyForm, pixKey: '52998224725' };
    expect(hasDonationMethodChanged(initial, pixChangedForm)).toBe(true);
    expect(
      toUpdateDonationSettingsPayload(pixChangedForm, {
        initial,
        currentPassword: 'SenhaAtual123!',
      })
    ).toEqual({
      currentPassword: 'SenhaAtual123!',
      donationMessage: 'Nova mensagem',
      pix: { keyType: 'CPF', key: '52998224725' },
    });

    // Só a transferência mudou: Pix e mensagem ficam de fora
    expect(
      toUpdateDonationSettingsPayload(
        { ...messageOnlyForm, supporterMessage: initial.supporterMessage, agency: '4321' },
        { initial, currentPassword: 'SenhaAtual123!' }
      )
    ).toEqual({
      currentPassword: 'SenhaAtual123!',
      bankTransfer: expect.objectContaining({ agency: '4321', accountType: 'CHECKING' }),
    });

    // Desativar PIX envia `pix: null`
    const cleared = toUpdateDonationSettingsPayload(
      { ...messageOnlyForm, pixEnabled: false },
      { initial, currentPassword: 'SenhaAtual123!' }
    );
    expect(cleared.pix).toBeNull();
    expect(cleared).not.toHaveProperty('bankTransfer');
  });

  it('traduz erros 422 aninhados do backend para nomes planos do formulário', () => {
    expect(
      mapDonationFieldErrors({
        'pix.key': 'Chave Pix inválida',
        'bankTransfer.bankNumber': 'Use 3 dígitos',
        'bankTransfer.accountNumber': 'Conta inválida',
        donationMessage: 'Muito longa',
        currentPassword: 'Senha incorreta',
      })
    ).toEqual({
      pixKey: 'Chave Pix inválida',
      bankNumber: 'Use 3 dígitos',
      account: 'Conta inválida',
      supporterMessage: 'Muito longa',
      currentPassword: 'Senha incorreta',
    });
  });

  it('mascara CPF e formata CNPJ igual ao backend e escolhe o rótulo correto', () => {
    expect(maskHolderDocument('12345678909')).toBe('***.456.789-**');
    expect(maskHolderDocument('123.456.789-09')).toBe('***.456.789-**');
    expect(maskHolderDocument('***.456.789-**')).toBe('***.456.789-**');
    expect(maskHolderDocument('12345678000195')).toBe('12.345.678/0001-95');

    expect(holderDocumentLabel('***.456.789-**')).toBe('CPF');
    expect(holderDocumentLabel('12345678909')).toBe('CPF');
    expect(holderDocumentLabel('12.345.678/0001-95')).toBe('CNPJ');
    expect(holderDocumentLabel('12345678000195')).toBe('CNPJ');
  });

  describe('o que conta como mudança em relação ao que está salvo', () => {
    const saved = {
      supporterMessage: baseForm.supporterMessage,
      pix: { enabled: true, keyType: baseForm.pixKeyType, key: baseForm.pixKey },
      bankTransfer: {
        enabled: true,
        bankName: baseForm.bankName,
        bankNumber: baseForm.bankNumber,
        agency: baseForm.agency,
        account: baseForm.account,
        accountType: baseForm.accountType,
        holderName: baseForm.holderName,
        holderDocument: baseForm.holderDocument,
      },
    };
    const changedSections = (next: Partial<FinancialSettingsFormData>, initial = saved) =>
      Object.keys(
        toUpdateDonationSettingsPayload(
          { ...baseForm, ...next },
          { initial, currentPassword: 'SenhaAtual123!' }
        )
      ).sort();

    it.each<[Partial<FinancialSettingsFormData>, string]>([
      [{ pixKey: '52998224725' }, 'pix'],
      [{ pixKeyType: 'random' }, 'pix'],
      [{ pixEnabled: false }, 'pix'],
      [{ bankName: 'Nubank' }, 'bankTransfer'],
      [{ bankNumber: '260' }, 'bankTransfer'],
      [{ agency: '4321' }, 'bankTransfer'],
      [{ account: '99999-9' }, 'bankTransfer'],
      [{ accountType: 'poupanca' }, 'bankTransfer'],
      [{ holderName: 'Outra Pessoa' }, 'bankTransfer'],
      [{ holderDocument: '529.982.247-25' }, 'bankTransfer'],
      [{ bankEnabled: false }, 'bankTransfer'],
    ])('%j envia só a seção %s, com a senha', (next, section) => {
      expect(changedSections(next)).toEqual([section, 'currentPassword'].sort());
      expect(hasDonationMethodChanged(saved, { ...baseForm, ...next })).toBe(true);
    });

    it('espaços nas pontas e a pontuação do documento não são mudança', () => {
      const spaced = {
        supporterMessage: ` ${baseForm.supporterMessage} `,
        pixKey: ` ${baseForm.pixKey} `,
        bankName: ` ${baseForm.bankName} `,
        bankNumber: ` ${baseForm.bankNumber} `,
        agency: ` ${baseForm.agency} `,
        account: ` ${baseForm.account} `,
        holderName: ` ${baseForm.holderName} `,
      };
      expect(changedSections({ ...spaced, holderDocument: '12345678909' })).toEqual([]);

      // O mesmo quando os espaços estão no que foi salvo
      const { supporterMessage, pixKey, ...bank } = spaced;
      expect(
        changedSections(
          {},
          {
            supporterMessage,
            pix: { ...saved.pix, key: pixKey },
            bankTransfer: { ...saved.bankTransfer, ...bank },
          }
        )
      ).toEqual([]);
    });

    it('com o método desligado dos dois lados, o que ficou digitado não importa', () => {
      const off = {
        ...saved,
        pix: { ...saved.pix, enabled: false },
        bankTransfer: { ...saved.bankTransfer, enabled: false },
      };
      const next = { pixEnabled: false, bankEnabled: false, pixKey: 'outra', bankName: 'Outro' };

      expect(changedSections(next, off)).toEqual([]);
    });

    it('envia os dados sem espaços nas pontas e limpa com null', () => {
      const send = (next: Partial<FinancialSettingsFormData>) =>
        toUpdateDonationSettingsPayload({ ...baseForm, ...next }, { initial: saved });

      expect(send({ pixKey: ' 52998224725 ' }).pix).toEqual({ keyType: 'CPF', key: '52998224725' });
      expect(
        send({
          bankName: ' Nubank ',
          bankNumber: ' 260 ',
          agency: ' 0001 ',
          account: ' 1-1 ',
          holderName: ' Ana ',
          holderDocument: ' 52998224725 ',
        }).bankTransfer
      ).toEqual({
        bankName: 'Nubank',
        bankNumber: '260',
        agency: '0001',
        accountNumber: '1-1',
        accountType: 'CHECKING',
        holderName: 'Ana',
        holderDocument: '52998224725',
      });
      expect(send({ bankEnabled: false })).toEqual({ bankTransfer: null });
      expect(send({ supporterMessage: '  ' })).toEqual({ donationMessage: null });
    });
  });

  it('uma área ainda vazia vira campos em branco, nunca um método ativo', () => {
    expect(
      mapDonationSettings({
        missionaryId: 'm-1',
        revision: 0,
        donationMessage: null,
        pix: { status: 'PENDING', keyType: null, key: null },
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
      })
    ).toEqual({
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
    });
    expect(
      mapPublicDonation({ donationMessage: null, pix: null, bankTransfer: null }).supporterMessage
    ).toBe('');
  });

  it('só conta como configurado com todos os campos preenchidos', () => {
    expect(isPixConfigured(undefined)).toBe(false);
    expect(isPixConfigured({ enabled: true, key: '  ' })).toBe(false);
    expect(isPixConfigured({ enabled: false, key: 'a@b.org' })).toBe(false);
    expect(isBankTransferConfigured(undefined)).toBe(false);

    const full = {
      enabled: true,
      bankName: 'Banco',
      bankNumber: '001',
      agency: '1',
      account: '1-1',
      holderName: 'Ana',
      holderDocument: '1',
    };
    expect(isBankTransferConfigured(full)).toBe(true);
    expect(isBankTransferConfigured({ ...full, enabled: false })).toBe(false);
    for (const field of Object.keys(full).filter((key) => key !== 'enabled')) {
      expect(isBankTransferConfigured({ ...full, [field]: '  ' }), field).toBe(false);
    }
  });

  it('guarda a primeira mensagem de cada campo e não mexe em documento incompleto', () => {
    expect(mapDonationFieldErrors(undefined)).toEqual({});
    expect(mapDonationFieldErrors({ 'pix.key': 'primeira', pixKey: 'segunda' })).toEqual({
      pixKey: 'primeira',
    });
    expect(maskHolderDocument('123')).toBe('123');
  });

  it.each([
    ['cpf', 'CPF'],
    ['cnpj', 'CNPJ'],
    ['email', 'EMAIL'],
    ['phone', 'PHONE'],
    ['random', 'RANDOM'],
  ] as const)('a chave Pix %s vai e volta da API como %s', (pixKeyType, keyType) => {
    const form = { ...baseForm, pixKeyType, pixKey: 'chave' };
    expect(toUpdateDonationSettingsPayload(form).pix).toEqual({ keyType, key: 'chave' });
    expect(
      mapPublicDonation({
        donationMessage: 'Oi',
        pix: { keyType, key: 'chave' },
        bankTransfer: null,
      })
    ).toEqual({
      supporterMessage: 'Oi',
      pix: { enabled: true, keyType: pixKeyType, key: 'chave' },
      bankTransfer: EMPTY_FINANCIAL_CONFIG.bankTransfer,
    });
  });

  it.each([
    ['corrente', 'CHECKING'],
    ['poupanca', 'SAVINGS'],
    ['pagamento', 'PAYMENT'],
  ] as const)('a conta %s vai e volta da API como %s', (type, accountType) => {
    const sent = toUpdateDonationSettingsPayload({ ...baseForm, accountType: type }).bankTransfer!;
    expect(sent.accountType).toBe(accountType);

    const shown = mapPublicDonation({ donationMessage: null, pix: null, bankTransfer: sent });
    expect(shown.pix).toEqual(EMPTY_FINANCIAL_CONFIG.pix);
    expect(shown.bankTransfer).toMatchObject({ enabled: true, accountType: type });
  });

  it('sem um estado salvo, compara com a área vazia', () => {
    const empty = { ...baseForm, pixEnabled: false, bankEnabled: false, supporterMessage: '' };

    expect(toUpdateDonationSettingsPayload(empty)).toEqual({});
    expect(EMPTY_FINANCIAL_CONFIG).toEqual({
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
    });
  });

  it.each([
    ['donationMessage', 'supporterMessage'],
    ['currentPassword', 'currentPassword'],
    ['pix.keyType', 'pixKeyType'],
    ['pix.key', 'pixKey'],
    ['bankTransfer.bankName', 'bankName'],
    ['bankTransfer.bankNumber', 'bankNumber'],
    ['bankTransfer.agency', 'agency'],
    ['bankTransfer.accountNumber', 'account'],
    ['bankTransfer.accountType', 'accountType'],
    ['bankTransfer.holderName', 'holderName'],
    ['bankTransfer.holderDocument', 'holderDocument'],
  ])('o erro de %s aparece no campo %s', (apiField, formField) => {
    expect(mapDonationFieldErrors({ [apiField]: 'Revise' })).toEqual({ [formField]: 'Revise' });
  });
});

describe('saveDonationSettings', () => {
  beforeEach(() => void vi.mocked(callSealed).mockReset());
  const pix = { keyType: 'EMAIL', key: 'pix@missao.org' } as const;

  it('leaves only the message in the open: the version is sealed with the rest', async () => {
    const saved = { financial: EMPTY_FINANCIAL_CONFIG, revision: 4 };
    vi.mocked(callSealed).mockResolvedValue(saved);

    const changes = { donationMessage: 'Obrigado!', currentPassword: 'Senha@1', pix };
    await expect(saveDonationSettings(3, changes)).resolves.toEqual({ ok: true, data: saved });

    expect(callSealed).toHaveBeenCalledExactlyOnceWith(
      '/api/missionaries/donation-settings',
      {
        purpose: 'missionary.donation_settings.update',
        publicFields: { donationMessage: 'Obrigado!' },
        confidential: { revision: 3, currentPassword: 'Senha@1', pix },
      },
      'Não foi possível salvar suas configurações de doação.'
    );
  });

  it('sends the version even when only the message was removed', async () => {
    vi.mocked(callSealed).mockResolvedValue({});
    await saveDonationSettings(0, { donationMessage: null });
    await saveDonationSettings(0, { pix: null });
    expect(vi.mocked(callSealed).mock.calls.map(([, form]) => form)).toMatchObject([
      { publicFields: { donationMessage: null }, confidential: { revision: 0 } },
      { publicFields: {}, confidential: { revision: 0, pix: null } },
    ]);
  });

  it('names the refused fields as the form does', async () => {
    const refusal = new ApiError('Revise', 422, { 'pix.key': 'Inválida' }, 'E_VALIDATION_ERROR');
    vi.mocked(callSealed).mockRejectedValue(refusal);
    await expect(saveDonationSettings(3, { pix })).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { pixKey: 'Inválida' },
    });
  });
});
