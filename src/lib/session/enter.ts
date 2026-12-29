import type { AuthUser } from '@/lib/api/auth-response';
import { ApiError, CONNECTION_ERROR } from '@/lib/api/client';
import { sendSigned } from '@/lib/api/signedCall';
import { clearEnvelopeKeyCache, sealConfidentialFields } from '@/lib/crypto/piiEnvelope';
import { REFUSED_ENVELOPE, SUBMIT_AGAIN } from '@/lib/crypto/sealedClient';
import { readLocalState } from '@/lib/session/localState';
import { enterPageSession } from '@/lib/session/pageSession';
import { exclusively } from '@/lib/session/renewSession';
import { settleAll } from '@/lib/settleAll';
import {
  BrowserKeyUnavailableError,
  browserKeyOf,
  createBrowserKey,
  forgetBrowserKey,
  keepOnlyBrowserKey,
} from '@/lib/signature/browserKeys';
import { BOOTSTRAP } from '@/lib/signature/profile';
import { loadSigner } from '@/lib/signature/signedFetch';

type Entry = {
  path: '/api/auth/login' | '/api/auth/signup';
  /** What the sealed fields are for, checked by the API. */
  purpose: string;
  confidential: Record<string, unknown>;
  publicFields?: Record<string, unknown>;
  fallbackMessage: string;
};

type Entered = { user: AuthUser; contextId: string; accessExpiresAt: number };

/** Signed sign-out of the session this browser has now, which the new one replaces. */
async function farewell() {
  const now = await readLocalState();
  const key = now.state === 'active' ? await browserKeyOf(now.browserKey) : null;
  if (now.state !== 'active' || !key) return undefined;
  const { signRequest } = await loadSigner();
  const url = `${location.origin}/api/auth/logout`;
  return signRequest(key, { method: 'POST', url, contextId: now.contextId, data: {} });
}

/** Makes a key, seals the fields for it and signs. Nothing of this is ever repeated. */
async function enter({ path, purpose, confidential, publicFields, fallbackMessage }: Entry) {
  // First the clock and the previous session, then a key: without one nothing is sealed.
  const [leaving, key] = await settleAll([farewell(), createBrowserKey()]);
  const encryptedEnvelope = await sealConfidentialFields(purpose, confidential, key.thumbprint);
  const data = {
    ...publicFields,
    encryptedEnvelope,
    publicKey: key.publicJwk,
    ...(leaving ? { farewell: leaving } : {}),
  };
  try {
    const { user, ...session } = await sendSigned<Entered>(
      path,
      { key, contextId: BOOTSTRAP, data },
      fallbackMessage
    );
    await keepOnlyBrowserKey(key.thumbprint);
    enterPageSession({ ...session, browserKey: key.thumbprint });
    return { user };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // Refused for certain: there is no session for this key.
    if (error.status >= 400 && error.status < 500) await forgetBrowserKey(key.thumbprint);
    if (error.code !== REFUSED_ENVELOPE) throw error;
    clearEnvelopeKeyCache();
    throw new ApiError(SUBMIT_AGAIN, error.status, error.fieldErrors, error.code);
  }
}

/**
 * Opens a session tied to a new key of this browser (ADR-0012), while no other tab
 * enters, renews or leaves.
 *
 * @throws {BrowserKeyUnavailableError} This browser cannot keep a key; nothing was sent.
 * @throws {ApiError} The refusal, for the form.
 */
export async function enterSigned(entry: Entry): Promise<{ user: AuthUser }> {
  try {
    return await exclusively(() => enter(entry));
  } catch (error) {
    if (error instanceof ApiError || error instanceof BrowserKeyUnavailableError) throw error;
    console.error('[enter]', error);
    throw new ApiError(CONNECTION_ERROR, 0);
  }
}
