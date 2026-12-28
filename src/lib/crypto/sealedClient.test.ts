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

  it('never resends a refused envelope: asks to submit again, then seals with the new key', async () => {
    const oldKey = await generateTestKeyDescriptor('kid-old');
    const newKey = await generateTestKeyDescriptor('kid-new');
    const answerWith = (envelopeKey: unknown) =>
      new Response(JSON.stringify({ data: { envelopeKey } }), { status: 200 });
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(answerWith(oldKey.descriptor))
      .mockResolvedValueOnce(answerWith(newKey.descriptor));
    const action = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        status: 422,
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
        message: 'Envelope expirado ou chave rotacionada.',
      })
      .mockResolvedValueOnce({ ok: true as const, data: { saved: true } });
    const submit = () =>
      callSealedAction({
        purpose: 'account.signup',
        publicFields: { username: 'samuel_zt' },
        confidential: { email: 'privado@missao.org', password: 'Password@123' },
        action,
      });

    await expect(submit()).resolves.toMatchObject({
      ok: false,
      code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      message: 'Por segurança, este envio expirou. Confira os dados e envie de novo.',
    });
    expect(action).toHaveBeenCalledTimes(1);

    await expect(submit()).resolves.toEqual({ ok: true, data: { saved: true } });
    expect(action).toHaveBeenCalledTimes(2);
    const sent = action.mock.calls[1][0] as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(['encryptedEnvelope', 'username']);
    await expect(
      unsealPiiEnvelope(newKey.pair.privateKey, String(sent.encryptedEnvelope), 'account.signup')
    ).resolves.toEqual({ email: 'privado@missao.org', password: 'Password@123' });
  });

  it('keeps the key and the message of any other refusal', async () => {
    const key = await generateTestKeyDescriptor('kid-1');
    globalThis.fetch = vi.fn(
      async () => new Response(JSON.stringify({ data: { envelopeKey: key.descriptor } }))
    );
    const refusal = { ok: false as const, status: 422, code: 'E_VALIDATION_ERROR', message: 'Oi' };
    const submit = () =>
      callSealedAction({ purpose: 'p', confidential: { a: 1 }, action: async () => refusal });

    await expect(submit()).resolves.toEqual(refusal);
    await submit();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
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

  it.each<[string, () => Response, string]>([
    [
      'the message of the BFF',
      () => new Response(JSON.stringify({ message: 'Sua sessão expirou.' }), { status: 401 }),
      'Sua sessão expirou.',
    ],
    [
      'the fallback, when a failure has no message even with data',
      () => new Response(JSON.stringify({ data: { encryptedPii: 'x' } }), { status: 500 }),
      'Não foi possível abrir.',
    ],
    [
      'the fallback, when nothing sealed came back',
      () => new Response(JSON.stringify({ data: { meta: 'ok' } }), { status: 200 }),
      'Não foi possível abrir.',
    ],
    [
      'the fallback, when the answer has no data',
      () => new Response('{}', { status: 200 }),
      'Não foi possível abrir.',
    ],
    [
      'the fallback, when the answer is not JSON',
      () => new Response('<html>', { status: 502 }),
      'Não foi possível abrir.',
    ],
  ])('a sealed read that fails throws %s', async (_, answer, message) => {
    globalThis.fetch = vi.fn(async () => answer());

    await expect(
      fetchSealedRead('/api/x', 'purpose', { fallbackMessage: 'Não foi possível abrir.' })
    ).rejects.toThrow(message);
  });

  it('has a message of its own when the caller gives none', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 500 }));

    await expect(fetchSealedRead('/api/x', 'purpose')).rejects.toThrow(
      'Não foi possível carregar os dados confidenciais.'
    );
  });
});
