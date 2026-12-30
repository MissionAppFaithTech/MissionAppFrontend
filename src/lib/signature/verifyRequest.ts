import { createPublicKey, timingSafeEqual, verify, type KeyObject } from 'node:crypto';
import { verifyMessage } from 'http-message-signatures/lib/httpbis';
import { publicKeySchema } from '@/lib/signature/publicKey';
import {
  ALGORITHM,
  CLOCK_SKEW_SECONDS,
  CONTENT_TYPE,
  FIELDS,
  LABEL,
  LIFETIME_SECONDS,
  PARAMETERS,
  SIGNED_CONTEXT_HEADER,
  TAG,
  contentDigest,
  thumbprint,
  type PublicKeyJwk,
} from '@/lib/signature/profile';

const DEFAULT_MAX_BYTES = 64 * 1024;
const SIGNATURE_BYTES = 64;

/**
 * The only `Signature-Input` accepted, byte by byte. Reading it this strictly leaves out
 * other labels, orders, parameters, repeated headers and older drafts all at once.
 */
const DESCRIPTION = new RegExp(
  `^${LABEL}=\\(${FIELDS.map((field) => `"${field}"`).join(' ')}\\)` +
    `;created=(?<created>\\d{10});expires=(?<expires>\\d{10})` +
    `;nonce="(?<nonce>[\\w-]{22})";alg="${ALGORITHM}";keyid="(?<keyid>[\\w-]{43})";tag="${TAG}"$`
);
const SIGNATURE = new RegExp(`^${LABEL}=:(?<value>[A-Za-z0-9+/]{86}==):$`);

/**
 * Remembers the one-time numbers for longer than a signature lives. `unknown` is a store
 * that did not answer, and `retryAfterSeconds` one that still cannot be trusted: neither
 * is ever a permission.
 */
export type ReplayStore = {
  reserve(
    browserKey: string,
    nonce: string
  ): Promise<'reserved' | 'repeated' | 'unknown' | { retryAfterSeconds: number }>;
};

/** Why a signed request was refused. Nothing ran, and the session is as it was. */
export class SignatureRefusal extends Error {
  constructor(
    public readonly code: 'E_INVALID_SIGNATURE' | 'E_REQUEST_REPLAY' | 'E_AUTH_UNAVAILABLE',
    public readonly status: 403 | 409 | 503,
    public readonly retryAfterSeconds?: number
  ) {
    super(code);
    this.name = 'SignatureRefusal';
  }
}

declare const verified: unique symbol;

/** A request that came from the browser that has the key. Only {@link verifyRequest} makes one. */
export type VerifiedBrowserRequest = {
  readonly [verified]: true;
  /** Thumbprint of the key that signed, as the API expects it. */
  readonly browserKey: string;
  readonly publicJwk: PublicKeyJwk;
  readonly contextId: string;
  readonly data: Record<string, unknown>;
};

export type VerifyOptions = {
  /** Complete public address of the request, query included. */
  url: string;
  /** Key of the session or, while signing in, where the signed body presents one. */
  publicJwk?: unknown;
  presentedKey?: (data: Record<string, unknown>) => unknown;
  contextId: string;
  store: ReplayStore;
  maxBytes?: number;
  /** UTC seconds. */
  now?: () => number;
};

const invalid = () => new SignatureRefusal('E_INVALID_SIGNATURE', 403);
const nowInSeconds = () => Math.floor(Date.now() / 1000);

const same = (a: string, b: string) => {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
};

async function browserKeyOf(
  jwk: unknown
): Promise<{ key: KeyObject; id: string; publicJwk: PublicKeyJwk }> {
  const parsed = publicKeySchema.safeParse(jwk);
  if (!parsed.success) throw invalid();
  try {
    // Node refuses a point that is not on the curve.
    const key = createPublicKey({ key: parsed.data satisfies PublicKeyJwk, format: 'jwk' });
    return { key, id: await thumbprint(parsed.data), publicJwk: parsed.data };
  } catch {
    throw invalid();
  }
}

/** The body as the page wrote it: an object, with no name repeated. */
function dataOf(text: string): Record<string, unknown> {
  try {
    const data: unknown = JSON.parse(text);
    const isObject = data instanceof Object && !Array.isArray(data);
    if (isObject && JSON.stringify(data) === text) return data as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  throw invalid();
}

function descriptionOf(headers: Headers, keyId: string, now: number) {
  const { created, expires, nonce, keyid } =
    DESCRIPTION.exec(headers.get('signature-input') ?? '')?.groups ?? {};
  const [from, until] = [Number(created), Number(expires)];
  const usable =
    from <= now + CLOCK_SKEW_SECONDS &&
    now < until &&
    from < until &&
    until - from <= LIFETIME_SECONDS;
  const canonical = nonce && Buffer.from(nonce, 'base64url').toString('base64url') === nonce;
  if (!usable || !canonical || !same(keyid, keyId)) throw invalid();
  return { nonce, until };
}

async function readBody(request: Request, maxBytes: number): Promise<string> {
  const announced = Number(request.headers.get('content-length') ?? 0);
  if (announced > maxBytes) throw invalid();
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > maxBytes) throw invalid();
  const digest = request.headers.get('content-digest') ?? '';
  if (!same(digest, await contentDigest(bytes))) throw invalid();
  return new TextDecoder().decode(bytes);
}

/**
 * Proves that a request was signed, a moment ago and for the first time, by the browser
 * that has the session's key (ADR-0012). Runs before anything is read from the API.
 *
 * @throws {SignatureRefusal} 403 for anything that does not match, 409 for a repeated
 *   request and 503 when nobody can tell whether it is repeated.
 */
export async function verifyRequest(
  request: Request,
  options: VerifyOptions
): Promise<VerifiedBrowserRequest> {
  const { url, contextId, store, maxBytes = DEFAULT_MAX_BYTES, now = nowInSeconds } = options;
  const { headers, method } = request;
  if (headers.get('content-type') !== CONTENT_TYPE) throw invalid();
  if (headers.get(SIGNED_CONTEXT_HEADER) !== contextId) throw invalid();
  const signature = SIGNATURE.exec(headers.get('signature') ?? '')?.groups?.value ?? '';
  if (Buffer.from(signature, 'base64').length !== SIGNATURE_BYTES) throw invalid();
  const data = dataOf(await readBody(request, maxBytes));
  const { key, id, publicJwk } = await browserKeyOf(
    options.presentedKey?.(data) ?? options.publicJwk
  );
  const { nonce, until } = descriptionOf(headers, id, now());

  const matches = await verifyMessage(
    {
      requiredFields: FIELDS,
      requiredParams: PARAMETERS,
      tolerance: CLOCK_SKEW_SECONDS,
      keyLookup: async () => ({
        id,
        algs: [ALGORITHM],
        verify: async (base, value) =>
          verify('sha256', base, { key, dsaEncoding: 'ieee-p1363' }, value),
      }),
    },
    { method, url, headers: Object.fromEntries(headers) }
  ).catch(() => false);
  if (!matches) throw invalid();

  const answer = await store.reserve(id, nonce);
  if (answer === 'repeated') throw new SignatureRefusal('E_REQUEST_REPLAY', 409);
  if (answer !== 'reserved') {
    const wait = answer === 'unknown' ? undefined : answer.retryAfterSeconds;
    throw new SignatureRefusal('E_AUTH_UNAVAILABLE', 503, wait);
  }
  // A request held up for longer than it lives has no effect.
  if (now() >= until) throw invalid();

  return { browserKey: id, publicJwk, contextId, data } as VerifiedBrowserRequest;
}
