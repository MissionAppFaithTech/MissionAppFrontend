import { Buffer } from 'buffer';
import { signMessage } from 'http-message-signatures/lib/httpbis';
import { serverNow } from '@/lib/session/clock';
import {
  ALGORITHM,
  CONTENT_TYPE,
  FIELDS,
  LABEL,
  LIFETIME_SECONDS,
  NONCE_BYTES,
  PARAMETERS,
  SIGNATURE_ALGORITHM,
  SIGNED_CONTEXT_HEADER,
  TAG,
  base64url,
  contentDigest,
} from '@/lib/signature/profile';

// The library writes `Buffer` as a global, which browsers do not have.
globalThis.Buffer ??= Buffer as unknown as typeof globalThis.Buffer;

export type SigningKey = { privateKey: CryptoKey; thumbprint: string };

/**
 * Signs one request (ADR-0012). Every call makes a new one-time number, so sending again
 * always means signing again.
 *
 * @returns The exact body and headers to send: changing either breaks the signature.
 */
export async function signRequest(
  { privateKey, thumbprint }: SigningKey,
  {
    method,
    url,
    contextId,
    data,
  }: { method: string; url: string; contextId: string; data: unknown }
): Promise<{ body: string; headers: Record<string, string> }> {
  const body = JSON.stringify(data);
  const created = serverNow();
  const { headers } = await signMessage(
    {
      name: LABEL,
      fields: FIELDS,
      params: PARAMETERS,
      paramValues: {
        created: new Date(created * 1000),
        expires: new Date((created + LIFETIME_SECONDS) * 1000),
        nonce: base64url(crypto.getRandomValues(new Uint8Array(NONCE_BYTES))),
        tag: TAG,
      },
      key: {
        id: thumbprint,
        alg: ALGORITHM,
        sign: async (base) =>
          Buffer.from(
            await crypto.subtle.sign(SIGNATURE_ALGORITHM, privateKey, new Uint8Array(base))
          ) as unknown as globalThis.Buffer,
      },
    },
    {
      method,
      url,
      headers: {
        [SIGNED_CONTEXT_HEADER]: contextId,
        'content-type': CONTENT_TYPE,
        'content-digest': await contentDigest(new TextEncoder().encode(body)),
      },
    }
  );
  return { body, headers: headers as Record<string, string> };
}
