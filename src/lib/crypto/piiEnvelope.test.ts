import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { BackendSecurityEnvelopeKey } from '@/types/backend';
import {
  createEphemeralReadKey,
  importAndVerifyBackendKey,
  sealPiiEnvelope,
  unsealPiiEnvelope,
} from './piiEnvelope';

async function generateBackendFixture(): Promise<{
  privateKey: CryptoKey;
  descriptor: BackendSecurityEnvelopeKey;
}> {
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
  const spkiSha256 = createHash('sha256').update(Buffer.from(spki)).digest('hex');

  return {
    privateKey: pair.privateKey,
    descriptor: {
      kid: spkiSha256.slice(0, 16),
      alg: 'RSA-OAEP-256',
      enc: 'A256GCM',
      jwk,
      spkiSha256,
    },
  };
}

describe('piiEnvelope (Web Crypto anti-MITM e BFF não confiável)', () => {
  it('rejeita chave pública adulterada ou fora da lista de pins anti-MITM', async () => {
    const { descriptor } = await generateBackendFixture();

    await expect(
      importAndVerifyBackendKey({ ...descriptor, spkiSha256: '0'.repeat(64) })
    ).rejects.toThrow(/divergente/);

    await expect(importAndVerifyBackendKey(descriptor, ['f'.repeat(64)])).rejects.toThrow(
      /pinning anti-MITM/
    );

    await expect(
      importAndVerifyBackendKey(descriptor, [descriptor.spkiSha256])
    ).resolves.toBeDefined();
  });

  it('sela payload confidencial em JWE compacto (5 partes) e abre apenas com a chave privada', async () => {
    const { privateKey, descriptor } = await generateBackendFixture();

    const jwe = await sealPiiEnvelope(
      descriptor,
      'account.email.update',
      { email: 'privado@missao.org', currentPassword: 'SenhaForte123!' },
      [descriptor.spkiSha256]
    );

    expect(jwe.split('.')).toHaveLength(5);
    expect(jwe).not.toContain('privado@missao.org');
    expect(jwe).not.toContain('SenhaForte123!');

    const opened = await unsealPiiEnvelope<{ email: string; currentPassword: string }>(
      privateKey,
      jwe,
      'account.email.update'
    );
    expect(opened).toEqual({ email: 'privado@missao.org', currentPassword: 'SenhaForte123!' });

    await expect(unsealPiiEnvelope(privateKey, jwe, 'missionary.identity.update')).rejects.toThrow(
      /purpose/
    );
  });

  it('gera par efêmero de leitura com chave privada não-extraível e decifra resposta do backend', async () => {
    const ephemeral = await createEphemeralReadKey();
    expect(ephemeral.privateKey.extractable).toBe(false);

    const decodedJwk = JSON.parse(
      Buffer.from(ephemeral.publicKeyHeader, 'base64url').toString('utf8')
    ) as JsonWebKey;
    const importedClientPub = await crypto.subtle.importKey(
      'jwk',
      decodedJwk,
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      true,
      ['encrypt']
    );
    const spki = await crypto.subtle.exportKey('spki', importedClientPub);
    const spkiSha256 = createHash('sha256').update(Buffer.from(spki)).digest('hex');

    const backendSealed = await sealPiiEnvelope(
      {
        kid: spkiSha256.slice(0, 16),
        alg: 'RSA-OAEP-256',
        enc: 'A256GCM',
        jwk: decodedJwk,
        spkiSha256,
      },
      'account.profile.read',
      { email: 'campo@missao.org', zip: '01310-100', district: 'Bela Vista' }
    );

    const opened = await unsealPiiEnvelope<{ email: string; zip: string; district: string }>(
      ephemeral.privateKey,
      backendSealed,
      'account.profile.read'
    );
    expect(opened).toEqual({
      email: 'campo@missao.org',
      zip: '01310-100',
      district: 'Bela Vista',
    });
  });
});
