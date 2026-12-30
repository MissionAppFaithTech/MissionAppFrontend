/** One name for the lock of the tab that asks and for the channel where it tells the others. */
const NAME = 'ma:status';
/** Longest wait before the first question; doubles up to `MAX_WAIT_SECONDS`. */
const FIRST_WAIT_SECONDS = 2;
const MAX_WAIT_SECONDS = 60;
/** After an outage everyone comes back within this time, not at the same second. */
const SPREAD_SECONDS = 30;
/** Services that answer "up" and still refuse are not asked in a loop. */
const BETWEEN_RETURNS_SECONDS = 60;
const TIMEOUT_MS = 5_000;

const now = () => performance.now() / 1_000;
let lastReturn = Number.NEGATIVE_INFINITY;

/** Resolves after `seconds`, or at once when `signal` aborts. */
const pause = (seconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, seconds * 1_000);
    signal.addEventListener('abort', done);
  });

const isVisible = () => document.visibilityState === 'visible';

/** Resolves when the person sees this tab, or at once when `signal` aborts. */
const seen = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const look = () => {
      if (!signal.aborted && !isVisible()) return;
      document.removeEventListener('visibilitychange', look);
      signal.removeEventListener('abort', look);
      resolve();
    };
    document.addEventListener('visibilitychange', look);
    signal.addEventListener('abort', look);
    look();
  });

type Answer = { signIn?: unknown; retryAfterSeconds?: unknown } | null;

/** @returns `up`, or how long the server asks to wait. */
async function ask(): Promise<'up' | number> {
  try {
    const response = await fetch('/api/status', {
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const status = (await response.json()) as Answer;
    if (status?.signIn === 'up') return 'up';
    return typeof status?.retryAfterSeconds === 'number' ? status.retryAfterSeconds : 0;
  } catch {
    return 0;
  }
}

/** Runs `task` in one tab at a time, where the browser can say which. */
async function inOneTab(signal: AbortSignal, task: () => Promise<void>): Promise<void> {
  if (!navigator.locks) return task();
  // Aborted while it waited for its turn: there is nothing to do anymore.
  await navigator.locks.request(NAME, { signal }, task).catch(() => {});
}

/**
 * Waits for the services after an outage (ADR-0014) and then calls `onReturn` once. Only
 * one visible tab asks, at growing random waits, and people come back spread over half a
 * minute. It repeats nothing the person sent: the caller decides what is safe to do.
 *
 * @param onReturn The services answer again and the person sees the tab.
 * @param retryAfterSeconds What the server asked to wait, if it did.
 * @returns Stops waiting.
 */
export function waitForServices(onReturn: () => void, retryAfterSeconds = 0): () => void {
  const over = new AbortController();
  const back = new AbortController();
  const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(NAME);
  tabs?.addEventListener('message', () => back.abort());
  let limit = FIRST_WAIT_SECONDS;
  let atLeast = retryAfterSeconds;

  async function askUntilHidden() {
    while (!back.signal.aborted && isVisible()) {
      await pause(Math.max(atLeast, Math.random() * limit), back.signal);
      if (back.signal.aborted || !isVisible()) return;
      const answer = await ask();
      if (answer === 'up') {
        tabs?.postMessage('up');
        back.abort();
        return;
      }
      atLeast = answer;
      limit = Math.min(limit * 2, MAX_WAIT_SECONDS);
    }
  }

  async function run() {
    while (!back.signal.aborted) {
      await seen(back.signal);
      await inOneTab(back.signal, askUntilHidden);
    }
    const sinceLast = now() - lastReturn;
    await pause(
      Math.max(Math.random() * SPREAD_SECONDS, BETWEEN_RETURNS_SECONDS - sinceLast),
      over.signal
    );
    await seen(over.signal);
    tabs?.close();
    if (over.signal.aborted) return;
    lastReturn = now();
    onReturn();
  }

  void run();
  return () => {
    over.abort();
    back.abort();
  };
}
