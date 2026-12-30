import { readLocalState } from '@/lib/session/localState';
import { isLeaving, pageContextId } from '@/lib/session/pageSession';
import { exclusively } from '@/lib/session/renewSession';

/**
 * What became of the session this page was opened with. `gone`: this browser has none.
 * `changed`: it has another. `unknown`: the server could not tell.
 */
export type TabCheck = 'same' | 'gone' | 'changed' | 'unknown';

let running: Promise<TabCheck> | undefined;

async function check(): Promise<TabCheck> {
  const contextId = await pageContextId();
  if (!contextId || isLeaving()) return 'same';
  const now = await readLocalState();
  if (now.state === 'unavailable') return 'unknown';
  if (now.state === 'absent') return 'gone';
  return now.state === 'active' && now.contextId === contextId ? 'same' : 'changed';
}

/**
 * Compares this page with the browser's cookies, after any sign-in, renewal or sign-out
 * that is still running. A visitor's page has nothing to compare. Never calls the API.
 */
export function checkPageSession(): Promise<TabCheck> {
  running ??= exclusively(check).finally(() => (running = undefined));
  return running;
}
