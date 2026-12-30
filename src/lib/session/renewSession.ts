import { serverNow } from '@/lib/session/clock';
import { readLocalState, type ActiveState, type LocalState } from '@/lib/session/localState';
import { readMark, writeMark, type RenewalMark } from '@/lib/session/renewalMark';
import { browserKeyOf, confirmGeneration, type BrowserKey } from '@/lib/signature/browserKeys';
import { signedFetch } from '@/lib/signature/signedFetch';

/**
 * Renews the session from the browser (ADR-0010, ADR-0012). An old refresh token ends
 * every session of the account, so only one tab may send it: every renewal goes through
 * here, under one lock shared by the tabs. An answer that is lost is recovered by asking
 * first whether the renewal took place.
 */

/** Shared by everything that changes the session cookies: sign-in, renewal and sign-out. */
const AUTH_LOCK = 'ma:auth';
/** Renews this long before the access expires; varies so that people do not renew together. */
const EARLY_SECONDS = { min: 15, max: 45 };
export const DEFAULT_RETRY_SECONDS = 5;
/** Leaves time to recover before the API's copy of the token expires. */
const RENEWAL_TIMEOUT_MS = 12_000;
const CHECK_TIMEOUT_MS = 5_000;
/** The API keeps the renewed token this long: a check older than this says nothing. */
const CHECK_VALID_SECONDS = 30;

/** Answers that prove the refresh token was not used. */
const NOT_USED = new Set([
  'E_AUTH_UNAVAILABLE',
  'E_COOKIE_KEY_UNAVAILABLE',
  'E_INVALID_SIGNATURE',
  'E_REFRESH_NOT_DUE',
  'E_REVOCATION_PENDING',
  'E_TOO_MANY_REQUESTS',
  'E_UNSIGNED_REQUEST',
]);

export type RenewalResult =
  | { kind: 'fresh'; accessExpiresAt: number }
  /** Sign in again. `security`: a used token came back and every session was ended. */
  | { kind: 'ended'; reason: 'expired' | 'security' }
  | { kind: 'conflict' }
  /** Another account signed in: the page belongs to a session that is not here. */
  | { kind: 'changed' }
  /** Nothing was sent, or the refusal was certain: wait and try again. */
  | { kind: 'unavailable'; retryAfterSeconds: number }
  /** The result is unknown and the automatic retry was used: only the person tries again. */
  | { kind: 'waiting'; retryAfterSeconds?: number }
  /** This browser cannot coordinate tabs, so the access just runs until it expires. */
  | { kind: 'unsupported' };

type Options = {
  /** The person pressed something, which allows one more retry. */
  byPerson?: boolean;
};

type Answer = {
  ok: boolean;
  status?: number;
  body: { code?: string; retryAfterSeconds?: number; data?: { state?: string } };
};

/** What the steps of one renewal share. */
type Renewal = { mark: RenewalMark; key: BrowserKey; byPerson: boolean };

const EXPIRED: RenewalResult = { kind: 'ended', reason: 'expired' };
const WAITING = { kind: 'waiting' } as const;

let running: Promise<RenewalResult> | undefined;
let early: { renewal: string; seconds: number } | undefined;
/** Last check that allowed a retry. Not repeated before each one: both count for the limit. */
let checked: { renewal: string; at: number } | undefined;

type Generation = Pick<RenewalMark, 'contextId' | 'generation'>;
const nameOf = ({ contextId, generation }: Generation) => `${contextId}:${generation}`;

/** Chosen once per generation, so checking again does not change the moment. */
function earlySecondsFor(session: ActiveState): number {
  const renewal = nameOf(session);
  if (early?.renewal !== renewal) {
    const { min, max } = EARLY_SECONDS;
    early = { renewal, seconds: min + Math.random() * (max - min) };
  }
  return early.seconds;
}

async function send(path: string, { mark, key }: Renewal, timeoutMs: number): Promise<Answer> {
  const { contextId, generation } = mark;
  try {
    const response = await signedFetch(path, { key, contextId, data: { generation }, timeoutMs });
    const body = (await response.json().catch(() => ({}))) as Answer['body'];
    return { ok: response.ok, status: response.status, body };
  } catch {
    return { ok: false, body: {} };
  }
}

const wasRefused = ({ body }: Answer) => Boolean(body.code && NOT_USED.has(body.code));

function withoutSession(state: Exclude<LocalState['state'], 'active'>): RenewalResult {
  // Reopening the page settles which of them stays.
  if (state === 'several') return { kind: 'changed' };
  if (state === 'conflict') return { kind: 'conflict' };
  if (state === 'absent') return EXPIRED;
  return { kind: 'unavailable', retryAfterSeconds: DEFAULT_RETRY_SECONDS };
}

/** An answer that settles the renewal, or `null` when nobody can tell. */
function certain({ status, body }: Answer): RenewalResult | null {
  if (status === 401) {
    return { kind: 'ended', reason: body.code === 'E_REFRESH_REUSED' ? 'security' : 'expired' };
  }
  if (body.code === 'E_CONTEXT_CHANGED') return { kind: 'changed' };
  if (body.code === 'E_SESSION_CONFLICT') return { kind: 'conflict' };
  if (body.code === 'E_REFRESH_RECOVERY_EXPIRED') return EXPIRED;
  return null;
}

function finish(result: RenewalResult): RenewalResult {
  writeMark(null);
  return result;
}

/** The new package if it reached the cookies, whatever happened to the answer. */
async function arrived({ mark, key }: Renewal): Promise<RenewalResult | null> {
  const now = await readLocalState();
  if (now.state === 'unavailable') return WAITING;
  if (now.state !== 'active') return finish(withoutSession(now.state));
  if (now.contextId !== mark.contextId) return finish({ kind: 'changed' });
  if (now.generation <= mark.generation) return null;
  await confirmGeneration(key.thumbprint, now.generation);
  return finish({ kind: 'fresh', accessExpiresAt: now.accessExpiresAt });
}

/**
 * Finds out what happened to a renewal without an answer, and repeats it once when it is
 * safe. It never uses the route that treats an old token as theft.
 */
async function recover(renewal: Renewal): Promise<RenewalResult> {
  const found = await arrived(renewal);
  if (found) return found;

  const { mark, byPerson } = renewal;
  const name = nameOf(mark);
  if (checked?.renewal !== name || serverNow() - checked.at >= CHECK_VALID_SECONDS) {
    const check = await send('/api/auth/refresh/check', renewal, CHECK_TIMEOUT_MS);
    if (!check.ok) return settle(check);
    if (check.body.data?.state === 'old') return finish(EXPIRED);
    checked = { renewal: name, at: serverNow() };
  }
  if (mark.retryUsed && !byPerson) return WAITING;

  writeMark({ ...mark, retryUsed: true });
  const resumed = await send('/api/auth/refresh/resume', renewal, RENEWAL_TIMEOUT_MS);
  if (!wasRefused(resumed)) checked = undefined;
  if (!resumed.ok) return settle(resumed);
  return (await arrived(renewal)) ?? WAITING;
}

/** The end of a renewal, or a wait that keeps its result unknown. */
function settle(answer: Answer): RenewalResult {
  const result = certain(answer);
  if (result) return finish(result);
  const { retryAfterSeconds } = answer.body;
  return retryAfterSeconds ? { ...WAITING, retryAfterSeconds } : WAITING;
}

async function renewUnderLock(contextId: string, byPerson: boolean): Promise<RenewalResult> {
  const before = await readLocalState();
  if (before.state !== 'active') return withoutSession(before.state);
  if (before.contextId !== contextId) return { kind: 'changed' };

  // Another tab may have renewed while this one waited for the lock.
  if (before.accessExpiresAt - serverNow() > earlySecondsFor(before)) {
    return { kind: 'fresh', accessExpiresAt: before.accessExpiresAt };
  }
  const key = await browserKeyOf(before.browserKey);
  if (!key) return EXPIRED;

  const { generation } = before;
  const left = readMark();
  const known = left?.contextId === contextId && left.generation === generation ? left : null;
  const mark: RenewalMark = known ?? {
    contextId,
    generation,
    start: serverNow(),
    pending: true,
    retryUsed: false,
  };
  const renewal: Renewal = { mark, key, byPerson };
  writeMark(mark);
  // A result still unknown, or cookies older than what this browser already confirmed.
  if (known || key.generation > generation) return recover(renewal);

  const answer = await send('/api/auth/refresh', renewal, RENEWAL_TIMEOUT_MS);
  const refusal = answer.ok ? null : certain(answer);
  if (refusal) return finish(refusal);
  if (wasRefused(answer)) {
    const { retryAfterSeconds = DEFAULT_RETRY_SECONDS } = answer.body;
    return finish({ kind: 'unavailable', retryAfterSeconds });
  }
  return recover(renewal);
}

/** Whether this browser can keep two tabs from changing the session at the same time. */
export const supportsAuthLock = () => typeof navigator !== 'undefined' && Boolean(navigator.locks);

/** Runs `task` while no other tab enters, renews or leaves, where the browser allows it. */
export async function exclusively<T>(task: () => Promise<T>): Promise<T> {
  if (!supportsAuthLock()) return task();
  return navigator.locks.request(AUTH_LOCK, { mode: 'exclusive' }, task);
}

/**
 * Makes sure the page's session can be used now, renewing it only when needed.
 *
 * @param contextId Session the page was opened with.
 */
export function renewSession(
  contextId: string,
  { byPerson = false }: Options = {}
): Promise<RenewalResult> {
  if (!supportsAuthLock()) return Promise.resolve({ kind: 'unsupported' });
  running ??= exclusively(() => renewUnderLock(contextId, byPerson)).finally(
    () => (running = undefined)
  );
  return running;
}
