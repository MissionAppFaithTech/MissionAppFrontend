'use server';

import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { ownerUsername, showSavedProfile } from '@/lib/server/profileCache';
import { sealedEnvelopeField } from '@/lib/server/sealedBff';
import { mapDonationFieldErrors, mapDonationSettings } from '@/services/donation.service';
import type { BackendDonationSettings } from '@/types/backend';
import type { FinancialConfigData } from '@/types/profile';

/**
 * Schema Zero-Trust BFF (ADR-0046): `currentPassword`, chave PIX e dados
 * bancários trafegam exclusivamente selados dentro de `encryptedEnvelope`.
 * Apenas `donationMessage` (público) trafega fora do envelope.
 */
const updateDonationSettingsInputSchema = z.strictObject({
  donationMessage: z.string().trim().max(500).nullable().optional(),
  encryptedEnvelope: sealedEnvelopeField.optional(),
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
