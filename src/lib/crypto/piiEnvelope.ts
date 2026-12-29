import { serverNow } from '@/lib/session/clock';
import type { BackendSecurityEnvelopeKey } from '@/types/backend';

const ENVELOPE_ALG = 'RSA-OAEP-256';
const ENVELOPE_ENC = 'A256GCM';
const ENVELOPE_TYP = 'missionapp-pii+jwe';
const ENVELOPE_TTL_SECONDS = 300;
const MAX_CLOCK_SKEW_SECONDS = 60;
const MAX_ENVELOPE_LIFETIME_SECONDS = 600;
const AES_256_KEY_BYTES = 32;
const GCM_IV_BYTES = 12;
const TAG_LENGTH_BITS = 128;
const TAG_LENGTH_BYTES = 16;
const MIN_RSA_MODULUS_BYTES = 256;
const MAX_RSA_MODULUS_BYTES = 512;
const BASE64URL_NON_EMPTY = /^[A-Za-z0-9_-]+$/;
const BASE64URL_MAYBE_EMPTY = /^[A-Za-z0-9_-]*$/;

export type KeyVerificationOptions = {
  /**
   * Força falha fechada quando `allowedPins` estiver vazio (por padrão ativo em
   * `NODE_ENV === 'production'`, exceto se `NEXT_PUBLIC_SECURITY_ENVELOPE_ALLOW_UNPINNED=true`).
   */
  requirePins?: boolean;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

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

function generateJti(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function shouldRequireEnvelopePins(): boolean {
  return (
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PUBLIC_SECURITY_ENVELOPE_ALLOW_UNPINNED !== 'true'
  );
}

/**
 * Importa a chave pública RSA-OAEP-256 publicada pelo backend, valida tamanho
 * de módulo (2048–4096 bits), calcula o SHA-256 real dos bytes SPKI e valida
 * contra `allowedPins` (proteção anti-MITM e anti-substituição de chave pelo
 * BFF — backend ADR-0046). Em produção opera fail-closed caso nenhum pin esteja
 * configurado.
 */
export async function importAndVerifyBackendKey(
  descriptor: BackendSecurityEnvelopeKey,
  allowedPins?: string[],
  options?: KeyVerificationOptions
): Promise<CryptoKey> {
  if (
    descriptor.alg !== ENVELOPE_ALG ||
    descriptor.enc !== ENVELOPE_ENC ||
    descriptor.jwk.kty !== 'RSA' ||
    typeof descriptor.jwk.n !== 'string' ||
    typeof descriptor.jwk.e !== 'string' ||
    !BASE64URL_NON_EMPTY.test(descriptor.jwk.n) ||
    !BASE64URL_NON_EMPTY.test(descriptor.jwk.e)
  ) {
    throw new Error('Descritor da chave pública de envelope inválido.');
  }

  const modulusLen = base64UrlToBytes(descriptor.jwk.n).byteLength;
  if (modulusLen < MIN_RSA_MODULUS_BYTES || modulusLen > MAX_RSA_MODULUS_BYTES) {
    throw new Error('Chave pública RSA fora do intervalo seguro (2048–4096 bits).');
  }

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
  const requirePins = options?.requirePins ?? shouldRequireEnvelopePins();
  if (normalizedPins.length === 0 && requirePins) {
    throw new Error(
      'Pinning anti-MITM obrigatório em produção: configure NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS.'
    );
  }
  if (normalizedPins.length > 0 && !normalizedPins.includes(computedPin)) {
    throw new Error('Chave pública rejeitada pelo pinning anti-MITM.');
  }

  return key;
}

/**
 * Sela campos PII confidenciais em um JWE compacto RFC 7516 (`RSA-OAEP-256` +
 * `A256GCM`) diretamente no browser via Web Crypto API, incluindo nonce `jti`
 * de uso único para proteção anti-replay distribuída no backend (ADR-0046).
 */
export async function sealPiiEnvelope(
  descriptor: BackendSecurityEnvelopeKey,
  purpose: string,
  data: Record<string, unknown>,
  allowedPins?: string[],
  options?: KeyVerificationOptions & { boundTo?: string }
): Promise<string> {
  const subtle = getSubtle();
  const rsaPublicKey = await importAndVerifyBackendKey(descriptor, allowedPins, options);

  const cekBytes = new Uint8Array(AES_256_KEY_BYTES);
  globalThis.crypto.getRandomValues(cekBytes);
  const iv = new Uint8Array(GCM_IV_BYTES);
  globalThis.crypto.getRandomValues(iv);

  try {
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
          alg: ENVELOPE_ALG,
          enc: ENVELOPE_ENC,
          kid: descriptor.kid,
          typ: ENVELOPE_TYP,
        })
      )
    );

    const now = serverNow();
    const plaintext = new TextEncoder().encode(
      JSON.stringify({
        purpose,
        jti: generateJti(),
        iat: now,
        exp: now + ENVELOPE_TTL_SECONDS,
        ...(options?.boundTo ? { boundTo: options.boundTo } : {}),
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
  } finally {
    cekBytes.fill(0);
  }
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
 * Abre no browser um JWE compacto selado pelo backend para a chave efêmera de
 * leitura, validando rigorosamente cabeçalho protegido (`alg`, `enc`, `typ`),
 * tamanhos de IV (12B), tag (16B) e CEK (32B), janela temporal (`iat`/`exp`),
 * `purpose` e estrutura do payload (ADR-0046).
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
  if (
    !BASE64URL_NON_EMPTY.test(encodedHeader) ||
    !BASE64URL_NON_EMPTY.test(encodedKey) ||
    !BASE64URL_NON_EMPTY.test(encodedIv) ||
    !BASE64URL_MAYBE_EMPTY.test(encodedCiphertext) ||
    !BASE64URL_NON_EMPTY.test(encodedTag)
  ) {
    throw new Error('Envelope JWE com codificação base64url inválida.');
  }

  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(encodedHeader)));
  } catch {
    throw new Error('Cabeçalho protegido do envelope JWE malformado.');
  }

  if (
    !isPlainObject(header) ||
    header.alg !== ENVELOPE_ALG ||
    header.enc !== ENVELOPE_ENC ||
    header.typ !== ENVELOPE_TYP
  ) {
    throw new Error('Cabeçalho protegido do envelope JWE inválido ou incompatível.');
  }

  const encryptedKey = base64UrlToBytes(encodedKey);
  const iv = base64UrlToBytes(encodedIv);
  const ciphertext = base64UrlToBytes(encodedCiphertext);
  const tag = base64UrlToBytes(encodedTag);

  if (iv.byteLength !== GCM_IV_BYTES || tag.byteLength !== TAG_LENGTH_BYTES) {
    throw new Error('Parâmetros AES-GCM inválidos no envelope JWE (IV ou tag).');
  }

  const cekBuf = await subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKey,
    toArrayBuffer(encryptedKey)
  );
  const cekView = new Uint8Array(cekBuf);
  try {
    if (cekView.byteLength !== AES_256_KEY_BYTES) {
      throw new Error('Chave de conteúdo (CEK) com tamanho inválido no envelope JWE.');
    }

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
      purpose?: unknown;
      iat?: unknown;
      exp?: unknown;
      data?: unknown;
    };

    if (!isPlainObject(parsed)) {
      throw new Error('Corpo do envelope JWE inválido.');
    }

    if (parsed.purpose !== expectedPurpose) {
      throw new Error('Envelope JWE com finalidade (purpose) incompatível.');
    }

    const now = serverNow();
    if (
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      !Number.isFinite(parsed.iat) ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= now ||
      parsed.iat > now + MAX_CLOCK_SKEW_SECONDS ||
      parsed.exp - parsed.iat > MAX_ENVELOPE_LIFETIME_SECONDS
    ) {
      throw new Error('Envelope JWE expirado ou com janela temporal inválida.');
    }

    if (!isPlainObject(parsed.data)) {
      throw new Error('Payload do envelope JWE inválido.');
    }

    return parsed.data as T;
  } finally {
    cekView.fill(0);
  }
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
 *
 * @param boundTo Chave do navegador que vai assinar o envio: a API recusa outra (ADR-0012).
 */
export async function sealConfidentialFields(
  purpose: string,
  data: Record<string, unknown>,
  boundTo?: string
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

  return sealPiiEnvelope(cachedDescriptor.value, purpose, data, configuredEnvelopeKeyPins(), {
    boundTo,
  });
}

export function clearEnvelopeKeyCache(): void {
  cachedDescriptor = null;
}
