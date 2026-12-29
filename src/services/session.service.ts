import { ApiError, CONNECTION_ERROR } from '@/lib/api/client';
import { sendSigned } from '@/lib/api/signedCall';
import { clearLocalSession, leaveOnPurpose, pageSession } from '@/lib/session/pageSession';
import { exclusively } from '@/lib/session/renewSession';
import { browserKeyOf, forgetBrowserKey } from '@/lib/signature/browserKeys';
import { clearUserStores } from '@/stores/sessionStore';

/** Asks the server to end the session; `null` when it did not even clear the cookies. */
async function endSigned(contextId: string, browserKey: string): Promise<boolean | null> {
  const key = await browserKeyOf(browserKey);
  if (!key) return null;
  try {
    const { confirmed } = await sendSigned<{ confirmed: boolean }>(
      '/api/auth/logout',
      { key, contextId, data: {} },
      'Não foi possível sair'
    );
    return confirmed;
  } catch (error) {
    // Another account signed in: this page has nothing to end.
    if (error instanceof ApiError && error.status === 409) throw error;
    return null;
  }
}

/**
 * Ends the page's session, even after its access ended, and drops everything the browser
 * kept of the person. The caller navigates and calls `router.refresh()` so the server
 * re-reads the (now anonymous) session.
 *
 * @returns Whether the server confirmed the end; this browser leaves either way.
 * @throws {ApiError} This site is unreachable: the cookies are still set and nothing is
 *   cleared.
 */
export async function logout(): Promise<{ confirmed: boolean }> {
  const session = await pageSession();
  if (!session) {
    clearUserStores();
    return { confirmed: true };
  }
  const { contextId, browserKey } = session;
  const confirmed = await leaveOnPurpose(() =>
    exclusively(async () => {
      const ended = await endSigned(contextId, browserKey);
      if (ended === null && !(await clearLocalSession(contextId))) {
        throw new ApiError(CONNECTION_ERROR, 0);
      }
      return ended ?? false;
    })
  );
  await forgetBrowserKey(browserKey);
  clearUserStores();
  return { confirmed };
}
