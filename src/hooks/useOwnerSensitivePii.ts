'use client';

import { useEffect, useState } from 'react';
import { fetchSealedRead } from '@/lib/crypto/sealedClient';

export type OwnerSensitivePii = {
  email: string | null;
  phoneNumber: string | null;
  birthDate: string | null;
  identityDocument: string | null;
  zip: string | null;
  district: string | null;
};

type State =
  | { nonce: number; status: 'ready'; data: OwnerSensitivePii }
  | { nonce: number; status: 'error'; message: string };

/**
 * Carrega no browser a PII confidencial do titular (`email`, `phoneNumber`,
 * `birthDate`, `identityDocument`, `zip`, `district`) via proxy opaco
 * `/api/account/profile/sensitive` + chave RSA efêmera em memória (ADR-0045).
 * Nunca trafega texto plano pelo SSR ou BFF Next.js.
 */
export function useOwnerSensitivePii(enabled = true) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();
    fetchSealedRead<OwnerSensitivePii>('/api/account/profile/sensitive', 'account.profile.read', {
      signal: controller.signal,
      fallbackMessage: 'Não foi possível carregar os dados confidenciais da conta.',
    })
      .then(({ confidential }) => {
        setState({ nonce: reloadNonce, status: 'ready', data: confidential });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Não foi possível carregar os dados confidenciais da conta.';
        setState({ nonce: reloadNonce, status: 'error', message });
      });

    return () => controller.abort();
  }, [enabled, reloadNonce]);

  const current = state?.nonce === reloadNonce ? state : null;

  return {
    data: current?.status === 'ready' ? current.data : null,
    loading: enabled && current === null,
    error: current?.status === 'error' ? current.message : null,
    reload: () => setReloadNonce((n) => n + 1),
  };
}
