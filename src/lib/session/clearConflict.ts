import { exclusively } from '@/lib/session/renewSession';
import { announceSessionChange } from '@/lib/session/sessionChannel';
import { forgetEveryBrowserKey } from '@/lib/signature/browserKeys';

/** `changed`: the browser no longer holds what the screen saw, so nothing was removed. */
type Outcome = 'cleared' | 'changed' | 'offline';

async function clear(receipt: string): Promise<Outcome> {
  const response = await fetch('/api/auth/clear-local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ receipt }),
    cache: 'no-store',
  });
  if (response.status === 409) return 'changed';
  if (!response.ok) return 'offline';
  await forgetEveryBrowserKey();
  announceSessionChange();
  return 'cleared';
}

/**
 * Removes from this browser the sessions that the conflict screen saw, and their keys,
 * while no other tab enters or renews.
 */
export async function clearConflict(receipt: string): Promise<Outcome> {
  try {
    return await exclusively(() => clear(receipt));
  } catch {
    return 'offline';
  }
}
