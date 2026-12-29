import type { ActionResult } from '@/lib/server/action';
import { ApiError, reportSessionEnd } from '@/lib/api/client';
import { ensureSession } from '@/lib/session/pageSession';
import {
  clearEnvelopeKeyCache,
  createEphemeralReadKey,
  sealConfidentialFields,
  unsealPiiEnvelope,
} from '@/lib/crypto/piiEnvelope';

const REFUSED_ENVELOPE = 'E_INVALID_ENCRYPTED_ENVELOPE';
const SUBMIT_AGAIN = 'Por segurança, este envio expirou. Confira os dados e envie de novo.';

/**
 * A form the API refused to open (its key changed, or it expired or was already used) is
 * never sent again by itself: the key is dropped and the person sends a new one. Any other
 * error comes back as it is.
 */
export function explainRefusedEnvelope(error: unknown): unknown {
  if (!(error instanceof ApiError) || error.code !== REFUSED_ENVELOPE) return error;
  clearEnvelopeKeyCache();
  return new ApiError(SUBMIT_AGAIN, error.status, error.fieldErrors, error.code);
}

/**
 * Executa uma Server Action BFF enviando `confidential` exclusivamente dentro
 * de `encryptedEnvelope` (JWE `RSA-OAEP-256` + `A256GCM`).
 *
 * Um envelope recusado (chave trocada, vencido ou já usado) nunca é reenviado
 * sozinho: a chave é descartada, e a pessoa confere os dados e envia de novo
 * (backend ADR-0048).
 */
export async function callSealedAction<TPublic extends Record<string, unknown>, TResult>(params: {
  purpose: string;
  confidential: Record<string, unknown>;
  publicFields?: TPublic;
  action: (payload: TPublic & { encryptedEnvelope: string }) => Promise<ActionResult<TResult>>;
}): Promise<ActionResult<TResult>> {
  const { purpose, confidential, publicFields, action } = params;
  const encryptedEnvelope = await sealConfidentialFields(purpose, confidential);
  const result = await action({ ...((publicFields ?? {}) as TPublic), encryptedEnvelope });
  if (result.ok || result.code !== REFUSED_ENVELOPE) return result;

  clearEnvelopeKeyCache();
  return { ...result, message: SUBMIT_AGAIN };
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
  const contextId = await ensureSession();
  const { privateKey, publicKeyHeader } = await createEphemeralReadKey();

  const response = await fetch(bffPath, {
    cache: 'no-store',
    signal: options?.signal,
    headers: {
      Accept: 'application/json',
      'x-client-encryption-key': publicKeyHeader,
      ...(contextId ? { 'x-missionapp-context': contextId } : {}),
    },
  });

  const body = (await response.json().catch(() => null)) as {
    message?: string;
    code?: string;
    data?: Record<string, unknown> & { encryptedPii?: string };
  } | null;

  if (!response.ok || !body?.data?.encryptedPii) {
    reportSessionEnd(response.status, body?.code);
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
