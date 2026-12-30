import { browserKeyOf } from '@/lib/signature/browserKeys';
import { loadSigner } from '@/lib/signature/signedFetch';

/**
 * Sign-out of a session that another one replaces, signed by its own key. Sent inside the
 * request that replaces it, which ends it on the API too.
 *
 * @returns `undefined` without the key: the session just leaves this browser.
 */
export async function signedFarewell(session: { contextId: string; browserKey: string }) {
  const key = await browserKeyOf(session.browserKey);
  if (!key) return undefined;
  const { signRequest } = await loadSigner();
  const url = `${location.origin}/api/auth/logout`;
  return signRequest(key, { method: 'POST', url, contextId: session.contextId, data: {} });
}
