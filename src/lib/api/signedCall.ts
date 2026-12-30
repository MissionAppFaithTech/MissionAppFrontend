import { ApiError, CONNECTION_ERROR, readAnswer } from '@/lib/api/client';
import { sealConfidentialFields } from '@/lib/crypto/piiEnvelope';
import { explainRefusedEnvelope } from '@/lib/crypto/sealedClient';
import { readLocalState } from '@/lib/session/localState';
import { ensureSession, pageSession, sessionFailure } from '@/lib/session/pageSession';
import { DEFAULT_RETRY_SECONDS } from '@/lib/session/renewSession';
import { browserKeyOf } from '@/lib/signature/browserKeys';
import { signedFetch, type SignedMethod, type SignedSend } from '@/lib/signature/signedFetch';

/** Sends a signed request, once, and returns its data or throws {@link ApiError}. */
export async function sendSigned<T>(
  path: string,
  send: SignedSend,
  fallbackMessage: string
): Promise<T> {
  let response: Response;
  try {
    response = await signedFetch(path, send);
  } catch (error) {
    console.error('[signed]', error);
    throw new ApiError(CONNECTION_ERROR, 0);
  }
  return (await readAnswer<{ data: T }>(response, fallbackMessage)).data;
}

/**
 * Private change signed by this browser (ADR-0012). An access that is ending is renewed
 * first; then the request leaves once and is never repeated.
 */
export async function callSigned<T>(
  path: string,
  data: Record<string, unknown>,
  fallbackMessage: string,
  options?: { method: SignedMethod }
): Promise<T> {
  return sendSigned<T>(path, { ...(await signer()), data, ...options }, fallbackMessage);
}

type SealedForm = {
  /** What the sealed fields are for, checked by the API. */
  purpose: string;
  confidential: Record<string, unknown>;
  publicFields?: Record<string, unknown>;
};

/**
 * {@link callSigned} for a form with private fields: only the API can open them, and only
 * for this session, so a captured form is useless anywhere else.
 */
export async function callSealed<T>(
  path: string,
  { purpose, confidential, publicFields }: SealedForm,
  fallbackMessage: string,
  options?: { method: SignedMethod }
): Promise<T> {
  const { key, contextId } = await signer();
  const encryptedEnvelope = await sealConfidentialFields(purpose, confidential, contextId);
  const data = { ...publicFields, encryptedEnvelope };
  try {
    return await sendSigned<T>(path, { key, contextId, data, ...options }, fallbackMessage);
  } catch (error) {
    throw explainRefusedEnvelope(error);
  }
}

/** Session and key of this page, with an access that lasts long enough for one request. */
async function signer(): Promise<Pick<SignedSend, 'key' | 'contextId'>> {
  await ensureSession({ byPerson: true });
  const session = await pageSession();
  const key = session && (await browserKeyOf(session.browserKey));
  if (!key) throw sessionFailure(await whyNoKey(session?.contextId));
  return { key, contextId: session.contextId };
}

/**
 * Without its key a session can change nothing, and only a new sign-in makes another. But
 * the key also goes away when someone else signs in from another tab.
 */
async function whyNoKey(contextId?: string): Promise<Parameters<typeof sessionFailure>[0]> {
  const now = contextId ? await readLocalState() : null;
  if (now?.state === 'conflict') return { kind: 'conflict' };
  if (now?.state === 'several') return { kind: 'changed' };
  if (now?.state === 'unavailable') {
    return { kind: 'unavailable', retryAfterSeconds: DEFAULT_RETRY_SECONDS };
  }
  if (now?.state === 'active' && now.contextId !== contextId) return { kind: 'changed' };
  return { kind: 'ended', reason: 'expired' };
}
