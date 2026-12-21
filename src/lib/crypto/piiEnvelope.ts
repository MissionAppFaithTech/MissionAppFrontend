import type { BackendSecurityEnvelopeKey } from '@/types/backend';

const ENVELOPE_TTL_SECONDS = 300;
const TAG_LENGTH_BITS = 128;
const TAG_LENGTH_BYTES = 16;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) indisponível neste ambiente.');
  }
  return subtle;
}

/**
 * Importa a chave pública RSA-OAEP-256 publicada pelo backend, calcula o
 * SHA-256 real dos bytes SPKI e valida contra `allowedPins` (proteção anti-MITM
 * e anti-substituição de chave pelo BFF — backend ADR-0045).
 */
export async function importAndVerifyBackendKey(
  descriptor: BackendSecurityEnvelopeKey,
  allowedPins?: string[]
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const key = await subtle.importKey(
    'jwk',
    descriptor.jwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['encrypt']
  );

  const spki = await subtle.exportKey('spki', key);
  const computedPin = bytesToHex(new Uint8Array(await subtle.digest('SHA-256', spki)));

  if (computedPin !== descriptor.spkiSha256.toLowerCase()) {
    throw new Error('Integridade da chave pública violada: fingerprint SPKI divergente.');
  }

  const normalizedPins = (allowedPins ?? []).map((pin) => pin.trim().toLowerCase()).filter(Boolean);
  if (normalizedPins.length > 0 && !normalizedPins.includes(computedPin)) {
    throw new Error('Chave pública rejeitada pelo pinning anti-MITM.');
  }

  return key;
}

/**
 * Sela campos PII confidenciais em um JWE compacto RFC 7516 (`RSA-OAEP-256` +
 * `A256GCM`) diretamente no browser via Web Crypto API, para que o Next.js BFF
 * trafegue apenas ciphertext opaco (backend ADR-0045).
 */
export async function sealPiiEnvelope(
  descriptor: BackendSecurityEnvelopeKey,
  purpose: string,
  data: Record<string, unknown>,
  allowedPins?: string[]
): Promise<string> {
  const subtle = getSubtle();
  const rsaPublicKey = await importAndVerifyBackendKey(descriptor, allowedPins);

  const cekBytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(cekBytes);
  const iv = new Uint8Array(12);
  globalThis.crypto.getRandomValues(iv);

  const aesKey = await subtle.importKey(
    'raw',
    toArrayBuffer(cekBytes),
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );
  const encryptedKeyBuf = await subtle.encrypt(
    { name: 'RSA-OAEP' },
    rsaPublicKey,
    toArrayBuffer(cekBytes)
  );

  const protectedHeader = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        alg: 'RSA-OAEP-256',
        enc: 'A256GCM',
        kid: descriptor.kid,
        typ: 'missionapp-pii+jwe',
      })
    )
  );

  const now = Math.floor(Date.now() / 1000);
  const plaintext = new TextEncoder().encode(
    JSON.stringify({
      purpose,
      iat: now,
      exp: now + ENVELOPE_TTL_SECONDS,
      data,
    })
  );

  const aad = new TextEncoder().encode(protectedHeader);
  const sealed = new Uint8Array(
    await subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(aad),
        tagLength: TAG_LENGTH_BITS,
      },
      aesKey,
      toArrayBuffer(plaintext)
    )
  );

  const ciphertext = sealed.slice(0, sealed.length - TAG_LENGTH_BYTES);
  const tag = sealed.slice(sealed.length - TAG_LENGTH_BYTES);

  return [
    protectedHeader,
    bytesToBase64Url(new Uint8Array(encryptedKeyBuf)),
    bytesToBase64Url(iv),
    bytesToBase64Url(ciphertext),
    bytesToBase64Url(tag),
  ].join('.');
}

export type EphemeralReadKeyPair = {
  privateKey: CryptoKey;
  /** Chave pública codificada em base64url para o header `x-client-encryption-key`. */
  publicKeyHeader: string;
};

/**
 * Gera um par RSA-OAEP-256 efêmero em memória (`extractable: false` na chave
 * privada) para leituras confidenciais via BFF sem expor texto plano ao servidor Next.
 */
export async function createEphemeralReadKey(): Promise<EphemeralReadKeyPair> {
  const subtle = getSubtle();
  const pair = await subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    false,
    ['encrypt', 'decrypt']
  );

  const publicJwk = await subtle.exportKey('jwk', pair.publicKey);
  const publicKeyHeader = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(publicJwk)));

  return {
    privateKey: pair.privateKey,
    publicKeyHeader,
  };
}

/**
 * Abre no browser um JWE compacto selado pelo backend para a chave efêmera de leitura.
 */
export async function unsealPiiEnvelope<T extends Record<string, unknown>>(
  privateKey: CryptoKey,
  compactJwe: string,
  expectedPurpose: string
): Promise<T> {
  const subtle = getSubtle();
  const parts = compactJwe.split('.');
  if (parts.length !== 5) {
    throw new Error('Envelope JWE malformado.');
  }

  const [encodedHeader, encodedKey, encodedIv, encodedCiphertext, encodedTag] = parts;
  const encryptedKey = base64UrlToBytes(encodedKey);
  const iv = base64UrlToBytes(encodedIv);
  const ciphertext = base64UrlToBytes(encodedCiphertext);
  const tag = base64UrlToBytes(encodedTag);

  const cekBuf = await subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKey,
    toArrayBuffer(encryptedKey)
  );
  const aesKey = await subtle.importKey('raw', cekBuf, { name: 'AES-GCM' }, false, ['decrypt']);

  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext, 0);
  combined.set(tag, ciphertext.length);

  const aad = new TextEncoder().encode(encodedHeader);
  const decryptedBuf = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
      tagLength: TAG_LENGTH_BITS,
    },
    aesKey,
    toArrayBuffer(combined)
  );

  const parsed = JSON.parse(new TextDecoder().decode(decryptedBuf)) as {
    purpose: string;
    exp: number;
    data: T;
  };
  if (parsed.purpose !== expectedPurpose) {
    throw new Error('Envelope JWE com finalidade (purpose) incompatível.');
  }

  return parsed.data;
}

/** Lê os pins configurados em `NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS` (separados por vírgula). */
export function configuredEnvelopeKeyPins(): string[] {
  return (process.env.NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS ?? '')
    .split(',')
    .map((pin) => pin.trim())
    .filter(Boolean);
}

let cachedDescriptor: { value: BackendSecurityEnvelopeKey; expiresAt: number } | null = null;

/**
 * Busca (com cache curto de 4 min em memória) o descritor da chave pública do
 * backend via rota BFF `/api/security/envelope-key` e sela os campos confidenciais.
 */
export async function sealConfidentialFields(
  purpose: string,
  data: Record<string, unknown>
): Promise<string> {
  if (!cachedDescriptor || cachedDescriptor.expiresAt <= Date.now()) {
    const res = await fetch('/api/security/envelope-key', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('Não foi possível obter a chave pública de criptografia do servidor.');
    }
    const body = (await res.json()) as { data?: { envelopeKey?: BackendSecurityEnvelopeKey } };
    if (!body.data?.envelopeKey) {
      throw new Error('Resposta inválida da chave pública de criptografia.');
    }
    cachedDescriptor = {
      value: body.data.envelopeKey,
      expiresAt: Date.now() + 4 * 60 * 1000,
    };
  }

  return sealPiiEnvelope(cachedDescriptor.value, purpose, data, configuredEnvelopeKeyPins());
}

export function clearEnvelopeKeyCache(): void {
  cachedDescriptor = null;
}
