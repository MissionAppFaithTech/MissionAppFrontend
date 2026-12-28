/**
 * Renews the session from the browser (ADR-0010). A used refresh token ends every
 * session of the account, so only one tab may send it, once: every renewal goes
 * through here, under one lock shared by the tabs.
 */

/** Shared by everything that changes the session cookies: sign-in, renewal and sign-out. */
const AUTH_LOCK = 'ma:auth';
/** Generation whose renewal was sent and never confirmed. Not a secret. */
const ATTEMPT_KEY = 'ma:renewal-attempt';
/** Renews this long before the access expires; varies so that people do not renew together. */
const EARLY_SECONDS = { min: 15, max: 45 };
const DEFAULT_RETRY_SECONDS = 5;
/** A request that hangs must not hold the lock of every tab. */
const READ_TIMEOUT_MS = 5_000;
const RENEWAL_TIMEOUT_MS = 15_000;

/** Answers that prove the refresh token was not used. */
const NOT_SENT = new Set([
  'E_AUTH_UNAVAILABLE',
  'E_COOKIE_KEY_UNAVAILABLE',
  'E_REVOCATION_PENDING',
  'E_TOO_MANY_REQUESTS',
]);

/** What `GET /api/auth/local-state` tells about this browser's cookies. */
export type LocalState =
  | { state: 'absent' | 'conflict' | 'unavailable' }
  | { state: 'active'; contextId: string; generation: number; accessExpiresAt: number };

export type RenewalResult =
  | { kind: 'fresh'; accessExpiresAt: number }
  /** Sign in again. `security`: a used token came back and every session was ended. */
  | { kind: 'ended'; reason: 'expired' | 'security' }
  | { kind: 'conflict' }
  /** Another account signed in: the page belongs to a session that is not here. */
  | { kind: 'changed' }
  /** Nothing was lost: wait and try again. */
  | { kind: 'unavailable'; retryAfterSeconds: number }
  /** This browser cannot coordinate tabs, so the access just runs until it expires. */
  | { kind: 'unsupported' };

type ErrorBody = { code?: string; retryAfterSeconds?: number };

let running: Promise<RenewalResult> | undefined;
let early: { attempt: string; seconds: number } | undefined;
/** Used when the browser blocks `localStorage`; still protects this tab. */
let attemptInMemory: string | null = null;

function lastAttempt(): string | null {
  try {
    return localStorage.getItem(ATTEMPT_KEY) ?? attemptInMemory;
  } catch {
    return attemptInMemory;
  }
}

function rememberAttempt(attempt: string | null) {
  attemptInMemory = attempt;
  try {
    if (attempt === null) localStorage.removeItem(ATTEMPT_KEY);
    else localStorage.setItem(ATTEMPT_KEY, attempt);
  } catch {
    // Blocked storage: the copy in memory remains.
  }
}

/** Chosen once per generation, so checking again does not change the moment. */
function earlySecondsFor(attempt: string): number {
  if (early?.attempt !== attempt) {
    const { min, max } = EARLY_SECONDS;
    early = { attempt, seconds: min + Math.random() * (max - min) };
  }
  return early.seconds;
}

async function readLocalState(): Promise<LocalState> {
  try {
    const response = await fetch('/api/auth/local-state', {
      cache: 'no-store',
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as LocalState) : { state: 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
}

async function sendRenewal(
  contextId: string
): Promise<{ ok: boolean; status?: number; body: ErrorBody }> {
  try {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedContextId: contextId }),
      cache: 'no-store',
      signal: AbortSignal.timeout(RENEWAL_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as ErrorBody;
    return { ok: response.ok, status: response.status, body };
  } catch {
    return { ok: false, body: {} };
  }
}

function withoutSession(state: 'absent' | 'conflict' | 'unavailable'): RenewalResult {
  if (state === 'conflict') return { kind: 'conflict' };
  if (state === 'absent') return { kind: 'ended', reason: 'expired' };
  return { kind: 'unavailable', retryAfterSeconds: DEFAULT_RETRY_SECONDS };
}

/** A refusal whose meaning is certain, or `null` when the token may have been used. */
function refusalOf(status: number | undefined, body: ErrorBody): RenewalResult | null {
  if (status === 401) {
    return { kind: 'ended', reason: body.code === 'E_REFRESH_REUSED' ? 'security' : 'expired' };
  }
  if (status === 409) return { kind: body.code === 'E_CONTEXT_CHANGED' ? 'changed' : 'conflict' };
  if (body.code && NOT_SENT.has(body.code)) {
    const retryAfterSeconds = body.retryAfterSeconds ?? DEFAULT_RETRY_SECONDS;
    return { kind: 'unavailable', retryAfterSeconds };
  }
  return null;
}

async function renewUnderLock(contextId: string): Promise<RenewalResult> {
  const before = await readLocalState();
  if (before.state !== 'active') return withoutSession(before.state);
  if (before.contextId !== contextId) return { kind: 'changed' };

  const attempt = `${before.contextId}:${before.generation}`;
  const remaining = before.accessExpiresAt - Date.now() / 1000;
  // Another tab may have renewed while this one waited for the lock.
  if (remaining > earlySecondsFor(attempt)) {
    return { kind: 'fresh', accessExpiresAt: before.accessExpiresAt };
  }
  if (lastAttempt() === attempt) return { kind: 'ended', reason: 'expired' };

  rememberAttempt(attempt);
  const answer = await sendRenewal(contextId);
  const refusal = answer.ok ? null : refusalOf(answer.status, answer.body);
  if (refusal) {
    rememberAttempt(null);
    return refusal;
  }

  // Accepted, or the answer was lost. Only the cookies tell whether the new package
  // arrived; if it did not, the same token is never sent again.
  const after = await readLocalState();
  const arrived = after.state === 'active' && `${after.contextId}:${after.generation}` !== attempt;
  if (!arrived) return { kind: 'ended', reason: 'expired' };
  rememberAttempt(null);
  return { kind: 'fresh', accessExpiresAt: after.accessExpiresAt };
}

/** Whether this browser can keep two tabs from changing the session at the same time. */
export const supportsAuthLock = () => typeof navigator !== 'undefined' && Boolean(navigator.locks);

/** Runs `task` while no other tab changes the session. Needs {@link supportsAuthLock}. */
export async function withAuthLock<T>(task: () => Promise<T>): Promise<T> {
  return navigator.locks.request(AUTH_LOCK, { mode: 'exclusive' }, task);
}

/**
 * Makes sure the page's session can be used now, renewing it only when needed.
 *
 * @param contextId Session the page was opened with.
 */
export function renewSession(contextId: string): Promise<RenewalResult> {
  if (!supportsAuthLock()) return Promise.resolve({ kind: 'unsupported' });
  running ??= withAuthLock(() => renewUnderLock(contextId)).finally(() => (running = undefined));
  return running;
}
