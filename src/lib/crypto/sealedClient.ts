import type { ActionResult } from '@/lib/server/action';
import {
  clearEnvelopeKeyCache,
  createEphemeralReadKey,
  sealConfidentialFields,
  unsealPiiEnvelope,
} from '@/lib/crypto/piiEnvelope';

const ROTATION_ERROR_CODE = 'E_INVALID_ENCRYPTED_ENVELOPE';

/**
 * Executa uma Server Action BFF enviando `confidential` exclusivamente dentro
 * de `encryptedEnvelope` (JWE `RSA-OAEP-256` + `A256GCM`), com retry único
 * automático caso a chave pública do backend tenha rotacionado no cache local.
 */
export async function callSealedAction<TPublic extends Record<string, unknown>, TResult>(params: {
  purpose: string;
  confidential: Record<string, unknown>;
  publicFields?: TPublic;
  action: (payload: TPublic & { encryptedEnvelope: string }) => Promise<ActionResult<TResult>>;
}): Promise<ActionResult<TResult>> {
  const { purpose, confidential, publicFields, action } = params;
  const base = (publicFields ?? {}) as TPublic;

  const attempt = async (): Promise<ActionResult<TResult>> => {
    const encryptedEnvelope = await sealConfidentialFields(purpose, confidential);
    return action({ ...base, encryptedEnvelope });
  };

  const first = await attempt();
  if (!first.ok && first.code === ROTATION_ERROR_CODE) {
    clearEnvelopeKeyCache();
    return attempt();
  }
  return first;
}

export type SealedReadEnvelope<TOuter extends Record<string, unknown>, TConfidential> = {
  outer: TOuter;
  confidential: TConfidential;
};

/**
 * Gera um par RSA-OAEP-256 efêmero não-extraível na RAM do browser, envia a
 * chave pública em `x-client-encryption-key` através de uma rota proxy opaca
 * do BFF (`no-store`) e abre `encryptedPii` localmente no browser.
 */
export async function fetchSealedRead<
  TConfidential extends Record<string, unknown>,
  TOuter extends Record<string, unknown> = Record<string, unknown>,
>(
  bffPath: string,
  expectedPurpose: string,
  options?: { signal?: AbortSignal; fallbackMessage?: string }
): Promise<SealedReadEnvelope<TOuter, TConfidential>> {
  const fallback = options?.fallbackMessage ?? 'Não foi possível carregar os dados confidenciais.';
  const { privateKey, publicKeyHeader } = await createEphemeralReadKey();

  const response = await fetch(bffPath, {
    cache: 'no-store',
    signal: options?.signal,
    headers: {
      Accept: 'application/json',
      'x-client-encryption-key': publicKeyHeader,
    },
  });

  const body = (await response.json().catch(() => null)) as {
    message?: string;
    data?: Record<string, unknown> & { encryptedPii?: string };
  } | null;

  if (!response.ok || !body?.data?.encryptedPii) {
    throw new Error(body?.message || fallback);
  }

  const { encryptedPii, ...outer } = body.data;
  const confidential = await unsealPiiEnvelope<TConfidential>(
    privateKey,
    encryptedPii,
    expectedPurpose
  );

  return {
    outer: outer as TOuter,
    confidential,
  };
}
