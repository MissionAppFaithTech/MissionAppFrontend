'use server';

import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { ownerUsername, showSavedProfile } from '@/lib/server/profileCache';
import { mapDonationFieldErrors, mapDonationSettings } from '@/services/donation.service';
import type { BackendDonationSettings } from '@/types/backend';
import type { FinancialConfigData } from '@/types/profile';

const pixInputSchema = z.strictObject({
  keyType: z.enum(['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'RANDOM']),
  key: z.string().trim().min(1).max(140),
});

const bankTransferInputSchema = z.strictObject({
  bankName: z.string().trim().min(1).max(120),
  bankNumber: z
    .string()
    .trim()
    .regex(/^\d{3}$/, 'O código do banco deve ter 3 dígitos.'),
  agency: z
    .string()
    .trim()
    .regex(/^\d{1,5}(-[\dxX])?$/, 'Agência inválida.'),
  accountNumber: z
    .string()
    .trim()
    .regex(/^\d{1,20}-?[\dxX]$/, 'Conta inválida.'),
  accountType: z.enum(['CHECKING', 'SAVINGS', 'PAYMENT']),
  holderName: z.string().trim().min(2).max(255),
  holderDocument: z.string().trim().min(11).max(18),
});

const updateDonationSettingsInputSchema = z.strictObject({
  currentPassword: z.string().min(1).optional(),
  donationMessage: z.string().trim().max(500).nullable().optional(),
  pix: pixInputSchema.nullable().optional(),
  bankTransfer: bankTransferInputSchema.nullable().optional(),
});

export type UpdateDonationSettingsInput = z.input<typeof updateDonationSettingsInputSchema>;

/**
 * Atualiza mensagem aos apoiadores, chave PIX e/ou dados de transferência
 * (`PATCH /api/v1/missionaries/donation-settings`). Traduz erros 422 aninhados
 * do backend para nomes planos do formulário.
 */
export async function updateDonationSettingsAction(
  input: UpdateDonationSettingsInput
): Promise<ActionResult<{ financial: FinancialConfigData }>> {
  const parsed = parseInput(
    updateDonationSettingsInputSchema,
    input,
    'Dados de doação inválidos.',
    { preserveNestedPaths: true }
  );
  if (!parsed.ok) {
    return {
      ...parsed,
      fieldErrors: mapDonationFieldErrors(parsed.fieldErrors),
    };
  }

  const result = await runWithSession(
    'actions/donation-settings',
    'Não foi possível salvar suas configurações de doação.',
    async (accessToken) => {
      const saved = await backendFetch<{ data: { donationSettings: BackendDonationSettings } }>(
        '/missionaries/donation-settings',
        { method: 'PATCH', body: parsed.data, accessToken }
      );
      const username = await ownerUsername(accessToken);
      return {
        financial: mapDonationSettings(saved.data.donationSettings),
        username,
      };
    }
  );

  if (!result.ok) {
    return {
      ...result,
      fieldErrors: mapDonationFieldErrors(result.fieldErrors),
    };
  }

  showSavedProfile(result.data.username);
  return { ok: true, data: { financial: result.data.financial } };
}
