import { vi } from 'vitest';
import { clearEnvelopeKeyCache, unsealPiiEnvelope } from '@/lib/crypto/piiEnvelope';

type CachedTestKeyPair = {
  privateKey: CryptoKey;
  envelopeKeyPayload: {
    kid: string;
    alg: 'RSA-OAEP-256';
    enc: 'A256GCM';
    spkiSha256: string;
    jwk: JsonWebKey;
  };
};

let cachedPairPromise: Promise<CachedTestKeyPair> | null = null;

async function getTestEnvelopeKeyPair(): Promise<CachedTestKeyPair> {
  if (!cachedPairPromise) {
    cachedPairPromise = (async () => {
      const pair = await crypto.subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['encrypt', 'decrypt']
      );
      const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
      const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
      const spkiSha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', spki)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      return {
        privateKey: pair.privateKey,
        envelopeKeyPayload: {
          kid: 'test-env-v1',
          alg: 'RSA-OAEP-256',
          enc: 'A256GCM',
          spkiSha256,
          jwk,
        },
      };
    })();
  }
  return cachedPairPromise;
}

/**
 * Intercepts `GET /api/security/envelope-key` with a real Web Crypto RSA-OAEP-256
 * keypair so service and component tests verify genuine end-to-end JWE sealing
 * and zero plaintext leakage at the BFF Server Action boundary.
 */
export async function mockEnvelopeKeyFetch() {
  clearEnvelopeKeyCache();
  const { privateKey, envelopeKeyPayload } = await getTestEnvelopeKeyPair();
  const originalFetch = globalThis.fetch;

  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === '/api/security/envelope-key' || url.endsWith('/api/security/envelope-key')) {
      return Promise.resolve(
        new Response(JSON.stringify({ data: { envelopeKey: envelopeKeyPayload } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    }
    return originalFetch(input, init);
  });

  return {
    privateKey,
    unseal: <T extends Record<string, unknown>>(envelope: string, expectedPurpose: string) =>
      unsealPiiEnvelope<T>(privateKey, envelope, expectedPurpose),
    restore: () => {
      spy.mockRestore();
      clearEnvelopeKeyCache();
    },
  };
}
