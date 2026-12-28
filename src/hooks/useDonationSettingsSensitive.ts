'use client';

import { useEffect, useState } from 'react';
import { fetchSealedRead } from '@/lib/crypto/sealedClient';
import { mapDonationSettings } from '@/services/donation.service';
import type { BackendDonationSettings } from '@/types/backend';
import type { FinancialConfigData } from '@/types/profile';

type ConfidentialDonationFields = {
  pixKey: string | null;
  agency: string | null;
  accountNumber: string | null;
  holderName: string | null;
  holderDocument: string | null;
};

type State =
  | { nonce: number; status: 'ready'; financial: FinancialConfigData; revision: number }
  | { nonce: number; status: 'error'; message: string };

/**
 * Carrega no browser as configurações financeiras privadas do missionário
 * (`pix.key`, `agency`, `accountNumber`, `holderName`, `holderDocument`) via
 * chave RSA-OAEP-256 efêmera, sem que o BFF Next.js veja esses dados (ADR-0046).
 */
export function useDonationSettingsSensitive(enabled = true) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    fetchSealedRead<ConfidentialDonationFields, { donationSettings?: BackendDonationSettings }>(
      '/api/missionaries/donation-settings/sensitive',
      'missionary.donation_settings.read',
      {
        signal: controller.signal,
        fallbackMessage: 'Não foi possível carregar suas configurações financeiras.',
      }
    )
      .then(({ outer, confidential }) => {
        const meta = outer.donationSettings;
        if (!meta) {
          throw new Error('Resposta financeira inválida do servidor.');
        }

        const merged: BackendDonationSettings = {
          missionaryId: meta.missionaryId,
          revision: meta.revision,
          donationMessage: meta.donationMessage,
          pix: {
            ...meta.pix,
            key: confidential.pixKey,
          },
          bankTransfer: {
            ...meta.bankTransfer,
            agency: confidential.agency,
            accountNumber: confidential.accountNumber,
            holderName: confidential.holderName,
            holderDocument: confidential.holderDocument,
          },
        };

        setState({
          nonce: reloadNonce,
          status: 'ready',
          financial: mapDonationSettings(merged),
          revision: merged.revision,
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Não foi possível carregar suas configurações financeiras.';
        setState({ nonce: reloadNonce, status: 'error', message });
      });

    return () => controller.abort();
  }, [enabled, reloadNonce]);

  const current = state?.nonce === reloadNonce ? state : null;

  return {
    settings: current?.status === 'ready' ? current : null,
    loading: enabled && current === null,
    error: current?.status === 'error' ? current.message : null,
    reload: () => setReloadNonce((n) => n + 1),
  };
}
