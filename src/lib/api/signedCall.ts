import { ApiError, CONNECTION_ERROR, readAnswer } from '@/lib/api/client';
import {
  announceSessionEnd,
  ensureSession,
  pageSession,
  SESSION_TEXT,
} from '@/lib/session/pageSession';
import { browserKeyOf } from '@/lib/signature/browserKeys';
import { signedFetch, type SignedSend } from '@/lib/signature/signedFetch';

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
  fallbackMessage: string
): Promise<T> {
  await ensureSession({ byPerson: true });
  const session = await pageSession();
  const key = session && (await browserKeyOf(session.browserKey));
  if (!key) {
    // Without its key a session can change nothing: only a new sign-in makes another.
    announceSessionEnd('expired');
    throw new ApiError(SESSION_TEXT.expired, 401, {}, 'E_SESSION_ENDED');
  }
  return sendSigned<T>(path, { key, contextId: session.contextId, data }, fallbackMessage);
}
