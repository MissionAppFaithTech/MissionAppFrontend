import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { sealedEnvelopeField } from '@/lib/server/sealedBff';
import { atCurrentPassword, withSignedSession } from '@/lib/server/signedRoute';
import { mapDonationSettings } from '@/services/donation.service';
import type { BackendDonationSettings } from '@/types/backend';

const route = {
  /**
   * Only the message to supporters is public. The password, the Pix key, the bank account
   * and the version of the data travel sealed for the API (backend ADR-0046).
   */
  schema: z.strictObject({
    donationMessage: z.string().trim().max(500).nullable().optional(),
    encryptedEnvelope: sealedEnvelopeField,
  }),
  tag: 'api/missionaries/donation-settings',
  fallback: 'Não foi possível salvar suas configurações de doação.',
  invalidMessage: 'Dados de doação inválidos.',
};

/**
 * Saves the message, the Pix key or the bank account. Data that changed since the form was
 * loaded answers 409 `E_DONATION_SETTINGS_STALE`, and nothing is saved.
 */
export function POST(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    const { data } = await backendFetch<{ data: { donationSettings: BackendDonationSettings } }>(
      '/missionaries/donation-settings',
      { method: 'PATCH', body: input, session, signed }
    ).catch(atCurrentPassword);
    await expirePublicProfile(session);
    const { donationSettings } = data;
    return NextResponse.json({
      data: {
        financial: mapDonationSettings(donationSettings),
        revision: donationSettings.revision,
      },
    });
  });
}
