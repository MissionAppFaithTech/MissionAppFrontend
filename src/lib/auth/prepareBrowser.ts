import { learnClock } from '@/lib/session/clock';

export type BrowserIntent = 'login' | 'signup';

let prepared: Promise<void> | undefined;

/**
 * Asks the BFF for the anonymous browser id before a sign-in or sign-up form is
 * used (`POST /api/auth/browser`). Best effort: without the id the API still
 * applies its limits by e-mail and by IP, so a failure never blocks the form.
 */
export function prepareBrowser(intent: BrowserIntent): Promise<void> {
  prepared ??= fetch('/api/auth/browser', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ intent }),
    credentials: 'same-origin',
    cache: 'no-store',
  }).then(
    (response) => {
      learnClock(response);
      if (!response.ok) prepared = undefined;
    },
    () => {
      prepared = undefined;
    }
  );
  return prepared;
}
