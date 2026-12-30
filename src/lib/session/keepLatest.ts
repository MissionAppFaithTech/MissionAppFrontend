import { ApiError } from '@/lib/api/apiError';
import { sendSigned } from '@/lib/api/signedCall';
import { signedFarewell } from '@/lib/session/farewell';
import { readLocalState } from '@/lib/session/localState';
import { SESSION_TEXT } from '@/lib/session/pageSession';
import { exclusively } from '@/lib/session/renewSession';
import { announceSessionChange } from '@/lib/session/sessionChannel';
import { settleAll } from '@/lib/settleAll';
import { browserKeyOf, forgetBrowserKey } from '@/lib/signature/browserKeys';

/** `done`: ask for the page again. `conflict`: only a new sign-in helps. */
type Outcome = 'done' | 'conflict' | 'unavailable';

const WITHOUT_CHOICE = {
  active: 'done',
  absent: 'done',
  conflict: 'conflict',
  unavailable: 'unavailable',
} as const;

async function keepLatest(): Promise<Outcome> {
  const now = await readLocalState();
  // Another tab may have settled it while this one waited for the lock.
  if (now.state !== 'several') return WITHOUT_CHOICE[now.state];

  const { latest, older } = now;
  const key = await browserKeyOf(latest.browserKey);
  // An older session never takes the place of one that this browser cannot prove.
  if (!key) return 'conflict';

  const leaving = await settleAll(
    older.map(async (session) => {
      const farewell = await signedFarewell(session);
      return { contextId: session.contextId, ...(farewell ? { farewell } : {}) };
    })
  );
  await sendSigned(
    '/api/auth/reconcile',
    { key, contextId: latest.contextId, data: { older: leaving } },
    SESSION_TEXT.unavailable
  );
  await settleAll(older.map(({ browserKey }) => forgetBrowserKey(browserKey)));
  announceSessionChange();
  return 'done';
}

/**
 * Two tabs signed the same person in at once: asks the server to keep the latest session
 * and to remove the others. Sent once; a failure is left for the person to retry.
 */
export async function keepLatestSession(): Promise<Outcome> {
  try {
    return await exclusively(keepLatest);
  } catch (error) {
    return error instanceof ApiError && error.code === 'E_SESSION_CONFLICT'
      ? 'conflict'
      : 'unavailable';
  }
}
