import { describe, expect, it } from 'vitest';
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
  toUpdateDonationSettingsPayload,
} from './donation.service';
import type { FinancialSettingsFormData } from '@/schemas/financial.schema';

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
    ).toMatchObject({
      currentPassword: 'SenhaAtual123!',
      pix: { keyType: 'CPF', key: '52998224725' },
      bankTransfer: { accountType: 'CHECKING', accountNumber: '12345-6' },
    });

    // Desativar PIX envia `pix: null`
    const cleared = toUpdateDonationSettingsPayload(
      { ...messageOnlyForm, pixEnabled: false },
      { initial: EMPTY_FINANCIAL_CONFIG, currentPassword: 'SenhaAtual123!' }
    );
    expect(cleared.pix).toBeNull();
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
});
