import { isSessionCookie, parseSessionCookie, slotOf, type Slot } from '@/lib/session/names';
import { proofDigest } from '@/lib/session/proof';
import {
  SessionKeyUnavailableError,
  openSession,
  type SealedSession,
  type SessionKeys,
} from '@/lib/session/sealedSession';

/** Above this the request is refused as a conflict instead of reading only the first ones. */
const MAX_SESSION_COOKIES = 12;
/** Difference accepted between this server's clock and the API's for a sign-in "in the future". */
const CLOCK_SKEW_SECONDS = 5;

/** Fields that must be the same in both packages of one session. */
const IDENTITY = ['sub', 'fid', 'writerEpoch', 'loginAt', 'exp', 'browserKey'] as const;

/**
 * What the browser sent. Only `session` may reach the API.
 * - `none`: signed out. `leftovers` are cookies that open nothing.
 * - `several`: complete sessions of one person, as when two tabs sign in at once. `latest`
 *   is the one to keep, once the API confirms it.
 * - `conflict`: sessions of different people, or cookies that contradict each other.
 * - `unavailable`: a problem of this server. The cookies must be kept.
 */
export type SessionReading =
  | { kind: 'none'; leftovers: string[] }
  | { kind: 'session'; session: SealedSession; leftovers: string[] }
  | { kind: 'several'; latest: SealedSession; older: SealedSession[]; leftovers: string[] }
  | { kind: 'conflict'; names: string[] }
  | { kind: 'unavailable' };

type Cookie = { name: string; value: string };
type Context = { proof?: string; packages: { slot: Slot; value: string }[]; names: string[] };
type ContextReading = 'conflict' | 'leftover' | SealedSession;

/** Session cookies of a raw `Cookie` header, duplicates included (`cookies()` hides them). */
export function sessionCookiesIn(header: string): Cookie[] {
  return header
    .split(';')
    .map((pair) => {
      const [name, ...value] = pair.split('=');
      return { name: name.trim(), value: value.join('=').trim() };
    })
    .filter(({ name }) => isSessionCookie(name));
}

/** Groups the cookies by session, or `null` when a name is repeated or malformed. */
function groupByContext(cookies: Cookie[]): Map<string, Context> | null {
  const contexts = new Map<string, Context>();
  const seen = new Set<string>();
  for (const { name, value } of cookies) {
    const parsed = parseSessionCookie(name);
    if (!parsed || seen.has(name)) return null;
    seen.add(name);

    const context = contexts.get(parsed.contextId) ?? { packages: [], names: [] };
    context.names.push(name);
    if (parsed.kind === 'proof') context.proof = value;
    else context.packages.push({ slot: parsed.slot, value });
    contexts.set(parsed.contextId, context);
  }
  return contexts;
}

function belongsTo(
  session: SealedSession,
  place: { contextId: string; slot: Slot; digest: string | null }
): boolean {
  return (
    session.contextId === place.contextId &&
    slotOf(session.generation) === place.slot &&
    session.proofDigest === place.digest
  );
}

/** The newest of two packages, only when one directly follows the other. */
function newest(sessions: SealedSession[]): SealedSession | null {
  const [older, newer = older] = sessions.sort((a, b) => a.generation - b.generation);
  if (older === newer) return older;
  const sameSession = IDENTITY.every((field) => older[field] === newer[field]);
  return sameSession && newer.generation === older.generation + 1 ? newer : null;
}

/** `null` when the times contradict each other, which this server never seals. */
function isOpen(session: SealedSession, now: number): boolean | null {
  const { loginAt, accessExpiresAt, idleExpiresAt, exp } = session;
  const ordered =
    loginAt <= now + CLOCK_SKEW_SECONDS &&
    loginAt < accessExpiresAt &&
    accessExpiresAt <= idleExpiresAt &&
    idleExpiresAt <= exp;
  return ordered ? now < idleExpiresAt : null;
}

async function readContext(
  contextId: string,
  { proof, packages }: Context,
  { keys, now }: { keys: SessionKeys; now: number }
): Promise<ContextReading> {
  // The proof outlives the packages, and a package without its proof is useless.
  if (proof === undefined || packages.length === 0) return 'leftover';

  const digest = proofDigest(proof);
  const sessions: SealedSession[] = [];
  for (const { slot, value } of packages) {
    const session = await openSession(value, keys);
    // Only a new sign-in opens a session of the current version.
    if (session === 'outdated') return 'leftover';
    if (!session || !belongsTo(session, { contextId, slot, digest })) return 'conflict';
    sessions.push(session);
  }

  const session = newest(sessions);
  const open = session && isOpen(session, now);
  if (!session || open === null) return 'conflict';
  // Expired access with an open session is still a session: it can be renewed.
  return open ? session : 'leftover';
}

/**
 * Latest sign-in first. The context breaks a tie, byte by byte, so that every server picks
 * the same one whatever order the cookies arrive in. A renewal never changes this order.
 */
function byLatest(a: SealedSession, b: SealedSession): number {
  if (a.loginAt !== b.loginAt) return b.loginAt - a.loginAt;
  return a.contextId < b.contextId ? 1 : -1;
}

/**
 * Finds the session of a request (ADR-0010). Never falls back to an older package,
 * never acts for one of several sessions, and never writes or deletes a cookie.
 *
 * @param header Raw `Cookie` header.
 */
export async function readSession(
  header: string | null,
  keys: () => SessionKeys,
  now = Math.floor(Date.now() / 1000)
): Promise<SessionReading> {
  const cookies = sessionCookiesIn(header ?? '');
  if (cookies.length === 0) return { kind: 'none', leftovers: [] };

  const conflict = { kind: 'conflict' as const, names: [...new Set(cookies.map((c) => c.name))] };
  const contexts = cookies.length > MAX_SESSION_COOKIES ? null : groupByContext(cookies);
  if (!contexts) return conflict;

  try {
    const found: SealedSession[] = [];
    const leftovers: string[] = [];
    for (const [contextId, context] of contexts) {
      const reading = await readContext(contextId, context, { keys: keys(), now });
      if (reading === 'conflict') return conflict;
      if (reading === 'leftover') leftovers.push(...context.names);
      else found.push(reading);
    }
    const [session, ...older] = found.toSorted(byLatest);
    if (!session) return { kind: 'none', leftovers };
    if (older.some(({ sub }) => sub !== session.sub)) return conflict;
    if (older.length > 0) return { kind: 'several', latest: session, older, leftovers };
    return { kind: 'session', session, leftovers };
  } catch (error) {
    if (error instanceof SessionKeyUnavailableError) return { kind: 'unavailable' };
    throw error;
  }
}
