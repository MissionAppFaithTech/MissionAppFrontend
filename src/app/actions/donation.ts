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
 * Apenas `revision` e `donationMessage` (públicos) trafegam fora do envelope.
 */
const updateDonationSettingsInputSchema = z.strictObject({
  revision: z.number().int().min(0),
  donationMessage: z.string().trim().max(500).nullable().optional(),
  encryptedEnvelope: sealedEnvelopeField.optional(),
});

export type UpdateDonationSettingsInput = z.input<typeof updateDonationSettingsInputSchema>;

/**
 * Atualiza mensagem aos apoiadores, chave PIX e/ou dados de transferência
 * (`PATCH /api/v1/missionaries/donation-settings`). Traduz erros 422 aninhados
 * do backend para nomes planos do formulário. Uma `revision` antiga volta como 409
 * `E_DONATION_SETTINGS_STALE`, sem salvar nada.
 */
export async function updateDonationSettingsAction(
  contextId: string | null,
  input: UpdateDonationSettingsInput
): Promise<ActionResult<{ financial: FinancialConfigData; revision: number }>> {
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
    contextId,
    'actions/donation-settings',
    'Não foi possível salvar suas configurações de doação.',
    async (session) => {
      const saved = await backendFetch<{ data: { donationSettings: BackendDonationSettings } }>(
        '/missionaries/donation-settings',
        { method: 'PATCH', body: parsed.data, session }
      );
      const username = await ownerUsername(session);
      return {
        financial: mapDonationSettings(saved.data.donationSettings),
        revision: saved.data.donationSettings.revision,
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

  const { username, financial, revision } = result.data;
  showSavedProfile(username);
  return { ok: true, data: { financial, revision } };
}
