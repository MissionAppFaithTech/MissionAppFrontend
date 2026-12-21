import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearEnvelopeKeyCache,
  sealPiiEnvelope,
  unsealPiiEnvelope,
} from '@/lib/crypto/piiEnvelope';
import { callSealedAction, fetchSealedRead } from '@/lib/crypto/sealedClient';

async function generateTestKeyDescriptor(kid: string) {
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
    pair,
    descriptor: {
      kid,
      alg: 'RSA-OAEP-256' as const,
      enc: 'A256GCM' as const,
      spkiSha256,
      jwk,
    },
  };
}

describe('sealedClient (deep Zero-Trust BFF client seam)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearEnvelopeKeyCache();
    vi.restoreAllMocks();
  });

  it('seals confidential fields into encryptedEnvelope and retries once if the backend rotated keys', async () => {
    const firstKey = await generateTestKeyDescriptor('kid-old');
    const secondKey = await generateTestKeyDescriptor('kid-new');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { envelopeKey: firstKey.descriptor } }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { envelopeKey: secondKey.descriptor } }), {
          status: 200,
        })
      );
    globalThis.fetch = fetchMock;

    const action = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        status: 422,
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
        message: 'Envelope expirado ou chave rotacionada.',
      })
      .mockResolvedValueOnce({
        ok: true as const,
        data: { saved: true },
      });

    const result = await callSealedAction({
      purpose: 'account.signup',
      publicFields: { username: 'samuel_zt' },
      confidential: { email: 'privado@missao.org', password: 'Password@123' },
      action,
    });

    expect(result).toEqual({ ok: true, data: { saved: true } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(action).toHaveBeenCalledTimes(2);

    const secondCallPayload = action.mock.calls[1][0] as Record<string, unknown>;
    expect(Object.keys(secondCallPayload).sort()).toEqual(['encryptedEnvelope', 'username']);
    expect(secondCallPayload.email).toBeUndefined();
    expect(secondCallPayload.password).toBeUndefined();

    const decrypted = await unsealPiiEnvelope<{ email: string; password: string }>(
      secondKey.pair.privateKey,
      String(secondCallPayload.encryptedEnvelope),
      'account.signup'
    );
    expect(decrypted).toEqual({ email: 'privado@missao.org', password: 'Password@123' });
  });

  it('generates an ephemeral non-extractable RSA keypair and unseals encryptedPii purely in browser RAM', async () => {
    globalThis.fetch = vi.fn(async (_url, init) => {
      const headers = new Headers(init?.headers);
      const encodedKey = headers.get('x-client-encryption-key');
      expect(encodedKey).toBeTruthy();

      const base64 = encodedKey!.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      const clientJwk = JSON.parse(atob(padded)) as JsonWebKey;
      const clientPub = await crypto.subtle.importKey(
        'jwk',
        clientJwk,
        { name: 'RSA-OAEP', hash: 'SHA-256' },
        true,
        ['encrypt']
      );
      const spki = await crypto.subtle.exportKey('spki', clientPub);
      const spkiSha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', spki)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      const encryptedPii = await sealPiiEnvelope(
        {
          kid: 'ephemeral-client',
          alg: 'RSA-OAEP-256',
          enc: 'A256GCM',
          spkiSha256,
          jwk: clientJwk,
        },
        'account.profile.read',
        { email: 'privado@missao.org', phoneNumber: '+5511999998888' }
      );

      return new Response(JSON.stringify({ data: { meta: 'ok', encryptedPii } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const res = await fetchSealedRead<{ email: string; phoneNumber: string }, { meta: string }>(
      '/api/account/profile/sensitive',
      'account.profile.read'
    );

    expect(res.outer).toEqual({ meta: 'ok' });
    expect(res.confidential).toEqual({
      email: 'privado@missao.org',
      phoneNumber: '+5511999998888',
    });
  });
});
