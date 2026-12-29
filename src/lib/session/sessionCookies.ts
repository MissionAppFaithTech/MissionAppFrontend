import { authCookieOptions } from '@/lib/auth/cookies';
import { cookiesOf, proofCookie, slotOf, tokensCookie } from '@/lib/session/names';
import {
  sealSession,
  type SealedSession,
  type SessionContents,
  type SessionKeys,
} from '@/lib/session/sealedSession';

/** Budget of one `name=value`: two sessions plus the site's other cookies fit in a request. */
const MAX_TOKENS_BYTES = 3072;

/** Fields a renewal must bring back exactly as they were. */
const UNCHANGED = [
  'sub',
  'fid',
  'contextId',
  'writerEpoch',
  'role',
  'loginAt',
  'proofDigest',
  'browserKey',
  'exp',
] as const;

export type CookieToSet = {
  name: string;
  value: string;
  options: typeof authCookieOptions & { expires: Date };
};

const until = (seconds: number) => ({ ...authCookieOptions, expires: new Date(seconds * 1000) });
const expired = (name: string): CookieToSet => ({ name, value: '', options: until(0) });

async function tokensToSet(contents: SessionContents, keys: SessionKeys): Promise<CookieToSet> {
  const name = tokensCookie(contents.contextId, slotOf(contents.generation));
  const value = await sealSession(contents, keys);
  const bytes = Buffer.byteLength(`${name}=${value}`);
  if (bytes > MAX_TOKENS_BYTES) throw new Error(`Session cookie too large: ${bytes} bytes`);
  return { name, value, options: until(contents.idleExpiresAt) };
}

/** Cookies of a new sign-in: the proof, which is never written again, and the first package. */
export async function cookiesForSignIn(
  contents: SessionContents,
  proof: string,
  keys: SessionKeys
): Promise<CookieToSet[]> {
  return [
    { name: proofCookie(contents.contextId), value: proof, options: until(contents.exp) },
    await tokensToSet(contents, keys),
  ];
}

/**
 * Cookies of a renewal: the new package in the other slot and the end of the used one,
 * in the same response.
 *
 * @throws When the API's answer is not the next generation of the same session.
 */
export async function cookiesForRenewal(
  previous: SealedSession,
  next: SessionContents,
  keys: SessionKeys
): Promise<CookieToSet[]> {
  const follows =
    next.generation === previous.generation + 1 &&
    UNCHANGED.every((field) => next[field] === previous[field]);
  if (!follows) throw new Error('The renewed session does not follow the previous one');
  return [
    await tokensToSet(next, keys),
    expired(tokensCookie(previous.contextId, slotOf(previous.generation))),
  ];
}

/** Ends one session in this browser, without touching any other. */
export const cookiesForSignOut = (contextId: string): CookieToSet[] =>
  cookiesOf(contextId).map(expired);

/** Ends exactly the session cookies that were read (`leftovers` or a conflict's `names`). */
export const cookiesToRemove = (names: readonly string[]): CookieToSet[] => names.map(expired);
