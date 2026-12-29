import { logoutAction } from '@/app/actions/auth';
import { callPublicAction } from '@/lib/api/callAction';
import { leaveOnPurpose, pageContextId } from '@/lib/session/pageSession';
import { supportsAuthLock, withAuthLock } from '@/lib/session/renewSession';
import { clearUserStores } from '@/stores/sessionStore';

/**
 * Ends the page's session on the backend and clears its cookies (Server Action); works
 * with an expired access, so nothing is renewed first. Then drops every user-scoped
 * store. The caller navigates and calls `router.refresh()` so the server re-reads the
 * (now anonymous) session. Throws `ApiError` when the server is unreachable: the cookies
 * are still set and nothing is cleared.
 */
export async function logout(): Promise<void> {
  const contextId = await pageContextId();
  const leave = () => callPublicAction(() => logoutAction(contextId));
  await leaveOnPurpose(() => (supportsAuthLock() ? withAuthLock(leave) : leave()));
  clearUserStores();
}
