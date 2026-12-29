/**
 * The one shape of a signed request (ADR-0012), shared by the browser that signs and the
 * server that checks: RFC 9421 with ECDSA P-256. Anything different is refused.
 */

/** Only signature a request may carry. */
export const LABEL = 'ma';
export const TAG = 'ma-web-v1';
export const ALGORITHM = 'ecdsa-p256-sha256';
export const CONTENT_TYPE = 'application/json';

/** Header with the session the page belongs to, or {@link BOOTSTRAP} before there is one. */
export const SIGNED_CONTEXT_HEADER = 'x-ma-context';
export const BOOTSTRAP = 'bootstrap';

/** Covered by every signature, in this order. */
export const FIELDS = [
  '@method',
  '@target-uri',
  SIGNED_CONTEXT_HEADER,
  'content-type',
  'content-digest',
];
export const PARAMETERS = ['created', 'expires', 'nonce', 'alg', 'keyid', 'tag'];

/** How long a signature may be used. */
export const LIFETIME_SECONDS = 30;
/** Difference accepted between the clocks of the browser and this server. */
export const CLOCK_SKEW_SECONDS = 5;
export const NONCE_BYTES = 16;

/** Public half of a browser key, with nothing else in it. */
export type PublicKeyJwk = { kty: 'EC'; crv: 'P-256'; x: string; y: string };

const ECDSA = { name: 'ECDSA', hash: 'SHA-256' } as const;
export const SIGNATURE_ALGORITHM = ECDSA;

const base64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));

/** `Content-Digest` of a body (RFC 9530). */
export async function contentDigest(body: Uint8Array<ArrayBuffer>): Promise<string> {
  return `sha-256=:${base64(await crypto.subtle.digest('SHA-256', body))}:`;
}

export function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Identifies a public key (RFC 7638): SHA-256 of its members in alphabetical order. */
export async function thumbprint({ crv, kty, x, y }: PublicKeyJwk): Promise<string> {
  const members = new TextEncoder().encode(JSON.stringify({ crv, kty, x, y }));
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', members)));
}
