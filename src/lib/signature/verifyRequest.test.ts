// @vitest-environment node
import { createHash, generateKeyPairSync, sign as nodeSign } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { contentDigest, thumbprint, type PublicKeyJwk } from '@/lib/signature/profile';
import { publicKeySchema } from '@/lib/signature/publicKey';
import { signRequest } from '@/lib/signature/signRequest';
import { SignatureRefusal, verifyRequest, type ReplayStore } from '@/lib/signature/verifyRequest';

const URL_SIGNED = 'https://site.test/api/auth/refresh?a=1&b=%20';
const CONTEXT = '7d1c0a52-96b1-4f3e-8a4b-1c2d3e4f5a6b';

async function newKey() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
    'verify',
  ]);
  const { x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const publicJwk = { kty: 'EC', crv: 'P-256', x: x!, y: y! } as const satisfies PublicKeyJwk;
  return { publicJwk, privateKey: pair.privateKey, thumbprint: await thumbprint(publicJwk) };
}

/** Accepts each number once, as the shared store does. */
function memoryStore(): ReplayStore & { seen: Set<string> } {
  const seen = new Set<string>();
  return {
    seen,
    async reserve(key, nonce) {
      const id = `${key}:${nonce}`;
      if (seen.has(id)) return 'repeated';
      seen.add(id);
      return 'reserved';
    },
  };
}

let key: Awaited<ReturnType<typeof newKey>>;
let store: ReturnType<typeof memoryStore>;
beforeEach(async () => {
  key = await newKey();
  store = memoryStore();
});

const DATA = { expectedContextId: CONTEXT, text: 'ação "à parte"' };

async function signed(changes: { url?: string; method?: string; contextId?: string } = {}) {
  const parts = { method: 'POST', url: URL_SIGNED, contextId: CONTEXT, ...changes };
  return signRequest(key, { ...parts, data: DATA });
}

type Sent = {
  url?: string;
  method?: string;
  body?: string;
  headers: Record<string, string>;
};

const receive = (
  { url = URL_SIGNED, method = 'POST', body, headers }: Sent,
  options: Partial<Parameters<typeof verifyRequest>[1]> = {}
) =>
  verifyRequest(new Request(url, { method, body, headers }), {
    url,
    publicJwk: key.publicJwk,
    contextId: CONTEXT,
    store,
    ...options,
  });

const codeOf = async (attempt: Promise<unknown>) => {
  try {
    await attempt;
    return 'accepted';
  } catch (error) {
    if (error instanceof SignatureRefusal) return error.code;
    throw error;
  }
};

describe('official examples', () => {
  it('RFC 9530: the digest of a body', async () => {
    const body = new TextEncoder().encode('{"hello": "world"}\n');
    expect(await contentDigest(body)).toBe(
      'sha-256=:RK/0qy18MlBSVnWgjwz6lZEWjP/lF5HF9bvEF8FabDg=:'
    );
  });

  it('RFC 7638: the thumbprint is the one jose computes', async () => {
    const { calculateJwkThumbprint } = await import('jose');
    expect(await thumbprint(key.publicJwk)).toBe(await calculateJwkThumbprint(key.publicJwk));
  });

  it('RFC 9421: what is signed is exactly the text of the standard', async () => {
    const { body, headers } = await signed();
    const parameters = headers['Signature-Input'].replace(/^ma=/, '');
    const base = [
      '"@method": POST',
      `"@target-uri": ${URL_SIGNED}`,
      `"x-ma-context": ${CONTEXT}`,
      '"content-type": application/json',
      `"content-digest": sha-256=:${createHash('sha256').update(body).digest('base64')}:`,
      `"@signature-params": ${parameters}`,
    ].join('\n');
    const signature = Buffer.from(headers['Signature'].slice('ma=:'.length, -1), 'base64');
    const verifies = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      await crypto.subtle.importKey(
        'jwk',
        key.publicJwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      ),
      signature,
      new TextEncoder().encode(base)
    );
    expect(verifies).toBe(true);
    expect(signature).toHaveLength(64);
  });
});

describe('verifyRequest', () => {
  it('accepts a request once and answers with what was signed', async () => {
    const request = await signed();

    expect(await receive(request)).toMatchObject({
      browserKey: key.thumbprint,
      contextId: CONTEXT,
      data: DATA,
    });
    expect(await codeOf(receive(request))).toBe('E_REQUEST_REPLAY');
    expect(await codeOf(receive(await signed()))).toBe('accepted');
  });

  it.each([
    ['method', { method: 'PUT' }],
    ['address', { url: 'https://site.test/api/auth/logout?a=1&b=%20' }],
    ['query order', { url: 'https://site.test/api/auth/refresh?b=%20&a=1' }],
    ['query encoding', { url: 'https://site.test/api/auth/refresh?a=1&b=+' }],
    ['origin', { url: 'https://other.test/api/auth/refresh?a=1&b=%20' }],
    ['body', { body: JSON.stringify({ ...DATA, text: 'other' }) }],
  ])('refuses another %s', async (_name, change) => {
    const request = await signed();
    expect(await codeOf(receive({ ...request, ...change }))).toBe('E_INVALID_SIGNATURE');
    expect(store.seen.size).toBe(0);
  });

  it('refuses another session, even when the signature is right', async () => {
    const other = '00000000-0000-4000-8000-000000000000';
    expect(await codeOf(receive(await signed({ contextId: other })))).toBe('E_INVALID_SIGNATURE');
    const request = await signed();
    request.headers['x-ma-context'] = other;
    expect(await codeOf(receive(request, { contextId: other }))).toBe('E_INVALID_SIGNATURE');
  });

  it('while signing in, uses the key inside the signed body', async () => {
    const entry = { publicKey: key.publicJwk, encryptedEnvelope: 'x' };
    const parts = { method: 'POST', url: URL_SIGNED, contextId: 'bootstrap' };
    const options = {
      publicJwk: undefined,
      contextId: 'bootstrap',
      presentedKey: (data: Record<string, unknown>) => data.publicKey,
    };
    const accepted = await receive(await signRequest(key, { ...parts, data: entry }), options);
    expect(accepted).toMatchObject({ browserKey: key.thumbprint, publicJwk: key.publicJwk });

    const { publicJwk } = await newKey();
    const swapped = await signRequest(key, { ...parts, data: { ...entry, publicKey: publicJwk } });
    expect(await codeOf(receive(swapped, options))).toBe('E_INVALID_SIGNATURE');
    const without = await signRequest(key, { ...parts, data: { encryptedEnvelope: 'x' } });
    expect(await codeOf(receive(without, options))).toBe('E_INVALID_SIGNATURE');
  });

  it('refuses the key of another browser', async () => {
    const request = await signed();
    const { publicJwk } = await newKey();
    expect(await codeOf(receive(request, { publicJwk }))).toBe('E_INVALID_SIGNATURE');
  });

  const input = (headers: Record<string, string>) => headers['Signature-Input'];
  it.each<[string, (headers: Record<string, string>) => void]>([
    ['no signature', (h) => delete h['Signature']],
    ['no description', (h) => delete h['Signature-Input']],
    ['another label', (h) => (h['Signature-Input'] = input(h).replace('ma=', 'sig='))],
    ['two signatures', (h) => (h['Signature-Input'] += `, ${input(h).replace('ma=', 'b=')}`)],
    ['a repeated description', (h) => (h['Signature-Input'] += `, ${input(h)}`)],
    ['a missing field', (h) => (h['Signature-Input'] = input(h).replace(' "content-digest"', ''))],
    [
      'another order',
      (h) =>
        (h['Signature-Input'] = input(h).replace(
          '"@method" "@target-uri"',
          '"@target-uri" "@method"'
        )),
    ],
    [
      'a field parameter',
      (h) => (h['Signature-Input'] = input(h).replace('"@method"', '"@method";req')),
    ],
    ['an extra parameter', (h) => (h['Signature-Input'] += ';extra="1"')],
    ['another tag', (h) => (h['Signature-Input'] = input(h).replace('ma-web-v1', 'ma-web-v2'))],
    [
      'another algorithm',
      (h) => (h['Signature-Input'] = input(h).replace('ecdsa-p256-sha256', 'hmac-sha256')),
    ],
    [
      'a changed signature',
      (h) => (h['Signature'] = `ma=:${Buffer.alloc(64, 7).toString('base64')}:`),
    ],
    ['a short signature', (h) => (h['Signature'] = `ma=:${Buffer.alloc(63).toString('base64')}:`)],
    [
      'the old draft',
      (h) => {
        h['Signature'] =
          `keyId="${key.thumbprint}",algorithm="hs2019",headers="(request-target)",signature="x"`;
        delete h['Signature-Input'];
      },
    ],
    [
      'another digest algorithm',
      (h) => (h['content-digest'] = h['content-digest'].replace('sha-256', 'sha-512')),
    ],
    ['two digests', (h) => (h['content-digest'] += `, ${h['content-digest']}`)],
    ['another content type', (h) => (h['content-type'] = 'application/json; charset=utf-8')],
  ])('refuses %s', async (_name, change) => {
    const request = await signed();
    change(request.headers);
    expect(await codeOf(receive(request))).toBe('E_INVALID_SIGNATURE');
    expect(store.seen.size).toBe(0);
  });

  /** Signs with chosen times and number, which the real signer never does. */
  async function forged(
    parameters: { created: number; expires: number; nonce?: string },
    text = JSON.stringify(DATA),
    contentType = 'application/json'
  ) {
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const { x, y } = pair.publicKey.export({ format: 'jwk' });
    const publicJwk = { kty: 'EC', crv: 'P-256', x: x!, y: y! } as const;
    const digest = `sha-256=:${createHash('sha256').update(text).digest('base64')}:`;
    const { created, expires, nonce = Buffer.alloc(16, 9).toString('base64url') } = parameters;
    const description = `("@method" "@target-uri" "x-ma-context" "content-type" "content-digest");created=${created};expires=${expires};nonce="${nonce}";alg="ecdsa-p256-sha256";keyid="${await thumbprint(publicJwk)}";tag="ma-web-v1"`;
    const base = `"@method": POST\n"@target-uri": ${URL_SIGNED}\n"x-ma-context": ${CONTEXT}\n"content-type": ${contentType}\n"content-digest": ${digest}\n"@signature-params": ${description}`;
    const signature = nodeSign('sha256', Buffer.from(base), {
      key: pair.privateKey,
      dsaEncoding: 'ieee-p1363',
    });
    const headers = {
      'x-ma-context': CONTEXT,
      'content-type': contentType,
      'content-digest': digest,
      'signature-input': `ma=${description}`,
      signature: `ma=:${signature.toString('base64')}:`,
    };
    return codeOf(receive({ body: text, headers }, { publicJwk }));
  }

  const now = () => Math.floor(Date.now() / 1000);
  it('uses the times of the plan: 30 s of life and 5 s between clocks', async () => {
    expect(await forged({ created: now(), expires: now() + 30 })).toBe('accepted');
    expect(await forged({ created: now(), expires: now() + 31 })).toBe('E_INVALID_SIGNATURE');
    expect(await forged({ created: now() + 4, expires: now() + 30 })).toBe('accepted');
    expect(await forged({ created: now() + 7, expires: now() + 30 })).toBe('E_INVALID_SIGNATURE');
    expect(await forged({ created: now() - 20, expires: now() })).toBe('E_INVALID_SIGNATURE');
    expect(await forged({ created: now(), expires: now() })).toBe('E_INVALID_SIGNATURE');
  });

  it('is exact at the limits of time', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 29) });
    try {
      expect(await forged({ created: now() + 5, expires: now() + 35 })).toBe('accepted');
      expect(await forged({ created: now() + 6, expires: now() + 36 })).toBe('E_INVALID_SIGNATURE');
      expect(await forged({ created: now() + 3, expires: now() + 3 })).toBe('E_INVALID_SIGNATURE');
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a one-time number outside its only form', async () => {
    const times = { created: now(), expires: now() + 30 };
    const canonical = Buffer.alloc(16).toString('base64url');
    for (const nonce of [canonical.slice(1), `${canonical}A`, `${canonical.slice(0, -1)}B`]) {
      expect(await forged({ ...times, nonce })).toBe('E_INVALID_SIGNATURE');
    }
  });

  it('refuses a body with a repeated name or that is not what a page writes', async () => {
    const times = { created: now(), expires: now() + 30 };
    for (const text of ['{"a":1,"a":2}', '{ "a": 1 }', '{"a":1', '"a"', '[]', 'null']) {
      expect(await forged(times, text)).toBe('E_INVALID_SIGNATURE');
    }
  });

  it('refuses another content type even when it is the one that was signed', async () => {
    const times = { created: now(), expires: now() + 30 };
    expect(await forged(times, undefined, 'text/plain')).toBe('E_INVALID_SIGNATURE');
  });

  it('refuses a body above the limit before reading what it says', async () => {
    expect(await codeOf(receive(await signed(), { maxBytes: 20 }))).toBe('E_INVALID_SIGNATURE');
  });

  it('accepts a body of exactly the limit, and refuses one announced as larger', async () => {
    const request = await signed();
    const maxBytes = new TextEncoder().encode(request.body).length;
    const announced = { ...request.headers, 'content-length': String(maxBytes + 1) };
    expect(await codeOf(receive({ ...request, headers: announced }, { maxBytes }))).toBe(
      'E_INVALID_SIGNATURE'
    );
    const exact = { ...request.headers, 'content-length': String(maxBytes) };
    expect(await codeOf(receive({ ...request, headers: exact }, { maxBytes }))).toBe('accepted');
  });

  it('without an answer about the number, waits instead of accepting', async () => {
    const down: ReplayStore = { reserve: async () => 'unknown' };
    const refusal = await receive(await signed(), { store: down }).catch((error) => error);
    expect(refusal).toMatchObject({ code: 'E_AUTH_UNAVAILABLE', status: 503 });
    expect(refusal.retryAfterSeconds).toBeUndefined();

    const starting: ReplayStore = { reserve: async () => ({ retryAfterSeconds: 40 }) };
    const told = await receive(await signed(), { store: starting }).catch((error) => error);
    expect(told).toMatchObject({ code: 'E_AUTH_UNAVAILABLE', status: 503, retryAfterSeconds: 40 });
  });

  it('refuses a request that waited past its end for the number', async () => {
    const request = await signed();
    const end = Number(/expires=(\d+)/.exec(request.headers['Signature-Input'])![1]);
    const heldUntil = (arrival: number) => {
      let clock = now();
      const slow: ReplayStore = {
        async reserve() {
          clock = arrival;
          return 'reserved';
        },
      };
      return codeOf(receive(request, { store: slow, now: () => clock }));
    };
    expect(await heldUntil(end - 1)).toBe('accepted');
    expect(await heldUntil(end)).toBe('E_INVALID_SIGNATURE');
  });

  it.each<[string, (jwk: PublicKeyJwk) => unknown]>([
    [
      'another curve',
      () => generateKeyPairSync('ec', { namedCurve: 'P-384' }).publicKey.export({ format: 'jwk' }),
    ],
    [
      'another type',
      () => generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ format: 'jwk' }),
    ],
    ['a private key', (jwk) => ({ ...jwk, d: jwk.x })],
    ['an extra field', (jwk) => ({ ...jwk, jku: 'https://other.test/keys' })],
    ['a point outside the curve', (jwk) => ({ ...jwk, y: jwk.x })],
    ['a short coordinate', (jwk) => ({ ...jwk, x: jwk.x.slice(1) })],
    ['a second spelling', (jwk) => ({ ...jwk, x: `${jwk.x}=` })],
    [
      'the same bytes spelled another way',
      ({ x, ...jwk }) => {
        // The last character has two bits that mean nothing.
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
        const last = alphabet[alphabet.indexOf(x[42]) + 1];
        return { ...jwk, x: `${x.slice(0, 42)}${last}` };
      },
    ],
    ['nothing', () => null],
  ])('refuses a public key that is %s', async (name, change) => {
    const publicJwk = change(key.publicJwk) as PublicKeyJwk;
    const wellFormed = name === 'a point outside the curve';
    expect(publicKeySchema.safeParse(publicJwk).success).toBe(wellFormed);
    expect(await codeOf(receive(await signed(), { publicJwk }))).toBe('E_INVALID_SIGNATURE');
  });
});
