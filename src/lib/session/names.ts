import { authCookieOptions } from '@/lib/auth/cookies';

/**
 * Session cookies (ADR-0010): one proof and up to two sealed token packages per
 * session, named after its context.
 *
 * `__Host-` makes the browser refuse a value set by a subdomain or over HTTP, so it
 * needs `Secure`: development on plain HTTP uses the bare names, which production
 * never reads.
 */
const PREFIX = authCookieOptions.secure ? '__Host-' : '';
const PROOF_PREFIX = `${PREFIX}ma-proof-`;
const TOKENS_PREFIX = `${PREFIX}ma-tokens-`;

/** UUID as the API writes it: lowercase, so names compare byte by byte. */
export const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Even generations live in slot 0 and odd ones in slot 1. */
export type Slot = 0 | 1;

export const slotOf = (generation: number): Slot => (generation % 2 === 0 ? 0 : 1);
export const proofCookie = (contextId: string) => `${PROOF_PREFIX}${contextId}`;
export const tokensCookie = (contextId: string, slot: Slot) =>
  `${TOKENS_PREFIX}${contextId}-${slot}`;

/** Every cookie a session may have, including the ones the browser does not hold now. */
export const cookiesOf = (contextId: string) => [
  proofCookie(contextId),
  tokensCookie(contextId, 0),
  tokensCookie(contextId, 1),
];

export type SessionCookieName =
  { kind: 'proof'; contextId: string } | { kind: 'tokens'; contextId: string; slot: Slot };

export const isSessionCookie = (name: string) =>
  name.startsWith(PROOF_PREFIX) || name.startsWith(TOKENS_PREFIX);

/** What a session cookie holds, or `null` when its name is malformed. */
export function parseSessionCookie(name: string): SessionCookieName | null {
  if (name.startsWith(PROOF_PREFIX)) {
    const contextId = name.slice(PROOF_PREFIX.length);
    return CANONICAL_UUID.test(contextId) ? { kind: 'proof', contextId } : null;
  }
  const [contextId, slot] = [name.slice(TOKENS_PREFIX.length, -2), name.slice(-2)];
  if (!CANONICAL_UUID.test(contextId) || (slot !== '-0' && slot !== '-1')) return null;
  return { kind: 'tokens', contextId, slot: slot === '-0' ? 0 : 1 };
}
