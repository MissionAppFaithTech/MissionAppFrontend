import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { BackendSecurityEnvelopeKey } from '@/types/backend';
import {
  createEphemeralReadKey,
  importAndVerifyBackendKey,
  sealPiiEnvelope,
  unsealPiiEnvelope,
} from './piiEnvelope';

async function generateBackendFixture(): Promise<{
  publicKey: CryptoKey;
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
    publicKey: pair.publicKey,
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

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

async function craftCustomJwe(params: {
  publicKey: CryptoKey;
  header: Record<string, unknown>;
  body: unknown;
  cekLength?: number;
  ivLength?: number;
  tagLengthBytes?: number;
}): Promise<string> {
  const cekBytes = randomBytes(params.cekLength ?? 32);
  const iv = randomBytes(params.ivLength ?? 12);
  const encryptedKey = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, params.publicKey, cekBytes)
  );
  const protectedHeader = Buffer.from(JSON.stringify(params.header), 'utf8').toString('base64url');

  // Para testar CEK com tamanho inválido (ex: 16B = AES-128), cifra com AES-GCM usando os próprios bytes
  const aesKey = await crypto.subtle.importKey('raw', cekBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
  ]);
  const tagBytesLen = params.tagLengthBytes ?? 16;
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: new TextEncoder().encode(protectedHeader),
        tagLength: tagBytesLen * 8,
      },
      aesKey,
      new TextEncoder().encode(JSON.stringify(params.body))
    )
  );
  const ct = sealed.slice(0, sealed.length - tagBytesLen);
  const tag = sealed.slice(sealed.length - tagBytesLen);

  return [
    protectedHeader,
    toBase64Url(encryptedKey),
    toBase64Url(iv),
    toBase64Url(ct),
    toBase64Url(tag),
  ].join('.');
}

describe('piiEnvelope (Web Crypto anti-MITM, anti-replay e testes adversariais)', () => {
  it('rejeita chave adulterada, fora dos pins, fraca/gigante ou sem pins em modo fail-closed de produção', async () => {
    const { descriptor } = await generateBackendFixture();

    await expect(
      importAndVerifyBackendKey({ ...descriptor, spkiSha256: '0'.repeat(64) })
    ).rejects.toThrow(/divergente/);

    await expect(importAndVerifyBackendKey(descriptor, ['f'.repeat(64)])).rejects.toThrow(
      /pinning anti-MITM/
    );

    // Fail-closed em produção quando NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS está ausente
    await expect(importAndVerifyBackendKey(descriptor, [], { requirePins: true })).rejects.toThrow(
      /Pinning anti-MITM obrigatório em produção/
    );

    // Rejeita RSA < 2048 bits ou > 4096 bits
    await expect(
      importAndVerifyBackendKey({
        ...descriptor,
        jwk: { kty: 'RSA', n: randomBytes(128).toString('base64url'), e: 'AQAB' },
      })
    ).rejects.toThrow(/intervalo seguro/);

    await expect(
      importAndVerifyBackendKey({
        ...descriptor,
        jwk: { kty: 'RSA', n: randomBytes(1024).toString('base64url'), e: 'AQAB' },
      })
    ).rejects.toThrow(/intervalo seguro/);

    // Pin válido passa mesmo em modo fail-closed
    await expect(
      importAndVerifyBackendKey(descriptor, [descriptor.spkiSha256], { requirePins: true })
    ).resolves.toBeDefined();
  });

  it('sela payload com jti único por chamada e abre apenas com a chave privada correspondente', async () => {
    const { privateKey, descriptor } = await generateBackendFixture();

    const jwe1 = await sealPiiEnvelope(
      descriptor,
      'account.email.update',
      { email: 'privado@missao.org', currentPassword: 'SenhaForte123!' },
      [descriptor.spkiSha256]
    );
    const jwe2 = await sealPiiEnvelope(
      descriptor,
      'account.email.update',
      { email: 'privado@missao.org', currentPassword: 'SenhaForte123!' },
      [descriptor.spkiSha256]
    );

    expect(jwe1.split('.')).toHaveLength(5);
    expect(jwe1).not.toEqual(jwe2);
    expect(jwe1).not.toContain('privado@missao.org');
    expect(jwe1).not.toContain('SenhaForte123!');

    // Decodifica manualmente para confirmar presença de jti único e typ correto
    const extractJti = async (jwe: string) => {
      const [h, k, iv, ct, tag] = jwe.split('.');
      const cek = await crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        privateKey,
        Buffer.from(k, 'base64url')
      );
      const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, [
        'decrypt',
      ]);
      const plain = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: Buffer.from(iv, 'base64url'),
          additionalData: new TextEncoder().encode(h),
          tagLength: 128,
        },
        aes,
        Buffer.concat([Buffer.from(ct, 'base64url'), Buffer.from(tag, 'base64url')])
      );
      return JSON.parse(new TextDecoder().decode(plain)) as { jti: string };
    };
    const body1 = await extractJti(jwe1);
    const body2 = await extractJti(jwe2);
    expect(body1.jti.length).toBeGreaterThanOrEqual(16);
    expect(body2.jti.length).toBeGreaterThanOrEqual(16);
    expect(body1.jti).not.toEqual(body2.jti);

    const opened = await unsealPiiEnvelope<{ email: string; currentPassword: string }>(
      privateKey,
      jwe1,
      'account.email.update'
    );
    expect(opened).toEqual({ email: 'privado@missao.org', currentPassword: 'SenhaForte123!' });

    await expect(unsealPiiEnvelope(privateKey, jwe1, 'missionary.identity.update')).rejects.toThrow(
      /purpose/
    );
  });

  it('rejeita envelopes expirados, iat no futuro, TTL excessivo, header inválido, IV/tag/CEK incorretos, Array e bit-flipping', async () => {
    const { publicKey, privateKey } = await generateBackendFixture();
    const now = Math.floor(Date.now() / 1000);
    const validHeader = { alg: 'RSA-OAEP-256', enc: 'A256GCM', typ: 'missionapp-pii+jwe' };
    const validBody = {
      purpose: 'account.profile.read',
      iat: now,
      exp: now + 300,
      data: { email: 'campo@missao.org' },
    };

    // 1. Expirado (anti-replay em leituras)
    const expired = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: { ...validBody, iat: now - 400, exp: now - 1 },
    });
    await expect(unsealPiiEnvelope(privateKey, expired, 'account.profile.read')).rejects.toThrow(
      /expirado|janela temporal/
    );

    // 2. iat no futuro além do clock skew
    const futureIat = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: { ...validBody, iat: now + 180, exp: now + 400 },
    });
    await expect(unsealPiiEnvelope(privateKey, futureIat, 'account.profile.read')).rejects.toThrow(
      /janela temporal/
    );

    // 3. TTL excessivo (> 600s)
    const hugeTtl = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: { ...validBody, iat: now, exp: now + 7200 },
    });
    await expect(unsealPiiEnvelope(privateKey, hugeTtl, 'account.profile.read')).rejects.toThrow(
      /janela temporal/
    );

    // 4. Header com typ/alg/enc errado
    for (const badHeader of [
      { alg: 'RSA-OAEP-256', enc: 'A256GCM', typ: 'JWT' },
      { alg: 'RSA-OAEP', enc: 'A256GCM', typ: 'missionapp-pii+jwe' },
      { alg: 'RSA-OAEP-256', enc: 'A128GCM', typ: 'missionapp-pii+jwe' },
    ]) {
      const badJwe = await craftCustomJwe({ publicKey, header: badHeader, body: validBody });
      await expect(unsealPiiEnvelope(privateKey, badJwe, 'account.profile.read')).rejects.toThrow(
        /Cabeçalho protegido/
      );
    }

    // 5. IV != 12B e tag != 16B
    const badIv = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: validBody,
      ivLength: 16,
    });
    await expect(unsealPiiEnvelope(privateKey, badIv, 'account.profile.read')).rejects.toThrow(
      /Parâmetros AES-GCM inválidos/
    );

    const shortTag = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: validBody,
      tagLengthBytes: 12,
    });
    await expect(unsealPiiEnvelope(privateKey, shortTag, 'account.profile.read')).rejects.toThrow(
      /Parâmetros AES-GCM inválidos/
    );

    // 6. CEK de 16 bytes (downgrade AES-128) rejeitado mesmo cifrado para a chave RSA
    const downgradeCek = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: validBody,
      cekLength: 16,
    });
    await expect(
      unsealPiiEnvelope(privateKey, downgradeCek, 'account.profile.read')
    ).rejects.toThrow(/CEK/);

    // 7. data como Array rejeitado
    const arrayData = await craftCustomJwe({
      publicKey,
      header: validHeader,
      body: { ...validBody, data: ['nao-eh-objeto'] },
    });
    await expect(unsealPiiEnvelope(privateKey, arrayData, 'account.profile.read')).rejects.toThrow(
      /Payload/
    );

    // 8. Bit-flipping em cada um dos 5 segmentos do JWE válido
    const validJwe = await craftCustomJwe({ publicKey, header: validHeader, body: validBody });
    const segments = validJwe.split('.');
    for (let i = 0; i < segments.length; i++) {
      const mutated = [...segments];
      const buf = Buffer.from(mutated[i], 'base64url');
      buf[0] ^= 0xff;
      mutated[i] = buf.toString('base64url');
      await expect(
        unsealPiiEnvelope(privateKey, mutated.join('.'), 'account.profile.read')
      ).rejects.toThrow();
    }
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
