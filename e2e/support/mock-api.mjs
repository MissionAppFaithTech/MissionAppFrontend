/**
 * Fake MissionApp backend for the e2e suite. Owner pages read the profile on the
 * server (ADR-0005) and save it through Server Actions (ADR-0006), so
 * `page.route` can no longer answer those calls: the app under test talks to
 * this server instead (`API_URL`, see playwright.config.ts).
 *
 * Each user (the token `sub`) gets their own copy of the fixture, so a spec that
 * edits its profile never changes what other specs read.
 *
 * Runs on its own port (3335 by default) so it never touches a real backend.
 */
import { createServer } from 'node:http';
import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  generateKeyPairSync,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import missionaryProfile from './missionary-profile.json' with { type: 'json' };
import { startReplayStore } from './replay-store.mjs';

startReplayStore(Number(process.env.E2E_REPLAY_STORE_PORT ?? '3345'));

const { publicKey: e2eRsaPublicKey, privateKey: e2eRsaPrivateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const e2ePublicJwk = e2eRsaPublicKey.export({ format: 'jwk' });
const e2ePublicSpkiSha256 = createHash('sha256')
  .update(e2eRsaPublicKey.export({ type: 'spki', format: 'der' }))
  .digest('hex');

function deepMergePlain(base, incoming) {
  const result = { ...base };
  for (const [k, v] of Object.entries(incoming ?? {})) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      result[k] &&
      typeof result[k] === 'object' &&
      !Array.isArray(result[k])
    ) {
      result[k] = deepMergePlain(result[k], v);
    } else {
      result[k] = v;
    }
  }
  return result;
}

function sealForClientHeader(clientKeyHeader, data, purpose) {
  const jwk = JSON.parse(Buffer.from(clientKeyHeader.trim(), 'base64url').toString('utf8'));
  const pubKey = createPublicKey({ key: jwk, format: 'jwk' });
  const cek = randomBytes(32);
  const iv = randomBytes(12);
  const encryptedKey = publicEncrypt(
    { key: pubKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    cek
  );
  const protectedHeader = Buffer.from(
    JSON.stringify({ alg: 'RSA-OAEP-256', enc: 'A256GCM', typ: 'missionapp-pii+jwe' }),
    'utf8'
  ).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const plaintext = Buffer.from(
    JSON.stringify({ purpose, jti: randomUUID(), iat: now, exp: now + 300, data }),
    'utf8'
  );
  const cipher = createCipheriv('aes-256-gcm', cek, iv);
  cipher.setAAD(Buffer.from(protectedHeader, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    protectedHeader,
    encryptedKey.toString('base64url'),
    iv.toString('base64url'),
    ciphertext.toString('base64url'),
    tag.toString('base64url'),
  ].join('.');
}

function unsealEnvelopeBody(body) {
  if (!body || typeof body.encryptedEnvelope !== 'string') return body;
  const parts = body.encryptedEnvelope.split('.');
  if (parts.length !== 5) {
    throw new Error('Malformed encryptedEnvelope');
  }
  const [encodedHeader, encodedKey, encodedIv, encodedCiphertext, encodedTag] = parts;
  const cek = privateDecrypt(
    {
      key: e2eRsaPrivateKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    Buffer.from(encodedKey, 'base64url')
  );
  const decipher = createDecipheriv('aes-256-gcm', cek, Buffer.from(encodedIv, 'base64url'));
  decipher.setAAD(Buffer.from(encodedHeader, 'utf8'));
  decipher.setAuthTag(Buffer.from(encodedTag, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  const parsed = JSON.parse(plaintext);
  const { encryptedEnvelope: _omitted, ...rest } = body;
  return deepMergePlain(rest, parsed.data ?? {});
}

function redactUserForWeb(user) {
  return { ...user, email: null, phoneNumber: null, birthDate: null };
}

function redactDonationForWeb(settings) {
  return {
    ...settings,
    pix: { ...settings.pix, key: null },
    bankTransfer: {
      ...settings.bankTransfer,
      agency: null,
      accountNumber: null,
      holderName: null,
      holderDocument: null,
    },
  };
}

function maskDocument(raw) {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return raw;
}

const donationSettingsByUser = new Map();
function defaultDonationSettings() {
  return {
    donationMessage:
      'Sua oferta voluntária sustenta nossa atuação missionária e projetos sociais. Que Deus abençoe sua generosidade!',
    pix: {
      status: 'ACTIVE',
      keyType: 'EMAIL',
      key: 'samuel@missao.org',
    },
    bankTransfer: {
      status: 'ACTIVE',
      bankName: 'Banco do Brasil',
      bankNumber: '001',
      agency: '1234-5',
      accountNumber: '98765-4',
      accountType: 'CHECKING',
      holderName: 'Samuel Mendonça',
      holderDocument: '529.982.247-25',
    },
  };
}
function donationSettingsOf(sub) {
  if (!donationSettingsByUser.has(sub)) {
    donationSettingsByUser.set(sub, { ...structuredClone(defaultDonationSettings()), revision: 0 });
  }
  return donationSettingsByUser.get(sub);
}
function publicDonationFor(settings) {
  return {
    donationMessage: settings.donationMessage,
    pix:
      settings.pix.status === 'ACTIVE' && settings.pix.keyType && settings.pix.key
        ? { keyType: settings.pix.keyType, key: settings.pix.key }
        : null,
    bankTransfer:
      settings.bankTransfer.status === 'ACTIVE' &&
      settings.bankTransfer.bankName &&
      settings.bankTransfer.accountNumber
        ? {
            bankName: settings.bankTransfer.bankName,
            bankNumber: settings.bankTransfer.bankNumber,
            agency: settings.bankTransfer.agency,
            accountNumber: settings.bankTransfer.accountNumber,
            accountType: settings.bankTransfer.accountType,
            holderName: settings.bankTransfer.holderName,
            holderDocument: maskDocument(settings.bankTransfer.holderDocument),
          }
        : null,
  };
}

const port = Number(process.env.E2E_MOCK_API_PORT || 3335);

/** Tokens for this user act like a session the backend already ended. */
const REVOKED_USER = 'e2e-revoked';
/**
 * The only account `POST /auth/login` accepts. `samuel+<tag>@privado.test` logs in
 * as a user of its own (`e2e-login-<tag>`), so a spec has an account of its own.
 */
const LOGIN = { email: /^samuel(?:\+([\w-]+))?@privado\.test$/, password: 'Senha@123' };
/** The "worker" cannot process the photos these users upload (`FAILED`). */
const failsPhotoProcessing = (sub) => sub.startsWith('e2e-photo-fail');

/** `POST /accounts` answers "e-mail em uso" for this address. */
const TAKEN_EMAIL = 'usado@missionapp.test';
/** `POST /accounts/missionaries` answers "CPF já cadastrado" for this document. */
const TAKEN_CPF = '11144477735';

/**
 * Catalogs searched like the backend (ADR-0041): accent and case insensitive,
 * 2 letters by prefix and 3+ by "contains", `limit` (default 10) and
 * `meta.hasMore`. Items created by the specs join the list.
 */
const catalogs = {
  faithCommunities: [
    {
      id: '019a0000-0000-7000-9000-00000000c001',
      name: 'Igreja Batista Central',
      phoneNumber: '+552134567890',
      addressLine1: 'Rua da Conceição, 100',
      addressLine2: null,
      city: 'Niterói',
      state: 'RJ',
      country: 'Brasil',
      postalCode: '24020080',
      website: 'https://ibcentral.org.br',
      pastorName: 'Pr. Carlos Mendes',
      pastorPhone: '+5521987654321',
    },
    {
      id: '019a0000-0000-7000-9000-00000000c002',
      name: 'Igreja Presbiteriana da Paz',
      phoneNumber: '+558132223333',
      addressLine1: 'Av. Boa Viagem, 500',
      addressLine2: null,
      city: 'Recife',
      state: 'PE',
      country: 'Brasil',
      postalCode: '51011000',
      website: null,
      pastorName: 'Pr. Marcos Lima',
      pastorPhone: '+5581999998888',
    },
  ],
  missionaryAgencies: [
    { id: '019a0000-0000-7000-9000-00000000a001', name: 'JOCUM', city: 'Contagem' },
    { id: '019a0000-0000-7000-9000-00000000a002', name: 'Missão Ágape', city: 'São Paulo' },
    ...Array.from({ length: 11 }, (_, index) => ({
      id: `019a0000-0000-7000-9000-00000000b${String(index + 1).padStart(3, '0')}`,
      name: `Missões Unidas ${String(index + 1).padStart(2, '0')}`,
      city: 'Recife',
    })),
  ],
};
let catalogSequence = 0;

const normalizeCatalog = (value = '') =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

const searchCatalog = (kind) => (request, response) => {
  const params = new URL(request.url ?? '/', 'http://localhost').searchParams;
  const term = normalizeCatalog(params.get('search') ?? '');
  if (params.has('search') && term.length < 2) {
    return send(response, 422, {
      message: 'Validation failure',
      code: 'E_VALIDATION_ERROR',
      errors: [{ field: 'search', rule: 'minLength', message: 'Too short', meta: { min: 2 } }],
    });
  }
  const limit = Math.min(Number(params.get('limit')) || 10, 20);
  const matches = catalogs[kind]
    .filter(({ name }) => {
      const key = normalizeCatalog(name);
      return !term || (term.length < 3 ? key.startsWith(term) : key.includes(term));
    })
    .sort((a, b) => normalizeCatalog(a.name).localeCompare(normalizeCatalog(b.name)));
  return send(response, 200, {
    data: { [kind]: matches.slice(0, limit) },
    meta: { hasMore: matches.length > limit },
  });
};

/** `POST /<catalog>` refuses this name with a field error (any 422 the API may send). */
const REFUSED_CATALOG_NAME = 'Cadastro Recusado';

/**
 * `POST /<catalog>`: the same name in the same city (accents and case aside)
 * reuses the existing item instead of duplicating it, like the backend.
 */
const createCatalogItem = (kind, singular) =>
  authenticated((_profile, body, response) => {
    if (body.name === REFUSED_CATALOG_NAME) {
      return send(response, 422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [{ field: 'name', rule: 'catalogName', message: 'Este nome não é aceito.' }],
      });
    }
    const key = (item) => `${normalizeCatalog(item.name)}|${normalizeCatalog(item.city)}`;
    const existing = catalogs[kind].find((item) => key(item) === key(body));
    if (existing) return send(response, 201, { data: { [singular]: existing } });
    catalogSequence += 1;
    const item = {
      id: `019a0000-0000-7000-9000-${String(catalogSequence).padStart(12, 'f')}`,
      name: body.name,
      phoneNumber: body.phoneNumber ?? null,
      addressLine1: body.addressLine1 ?? null,
      addressLine2: body.addressLine2 ?? null,
      city: body.city ?? null,
      state: body.state ?? null,
      country: body.country ?? null,
      postalCode: body.postalCode ?? null,
      website: body.website ?? null,
      pastorName: body.pastorName ?? null,
      pastorPhone: body.pastorPhone ?? null,
    };
    catalogs[kind].push(item);
    return send(response, 201, { data: { [singular]: item } });
  });

const profiles = new Map();

function profileOf(sub) {
  if (!profiles.has(sub)) profiles.set(sub, structuredClone(missionaryProfile));
  return profiles.get(sub);
}

/**
 * Direct upload (backend ADR-0040): the browser PUTs the file to the presigned
 * URL (`/storage/<id>` here), confirms it and the worker compresses it. The
 * first status read after the completion still says PROCESSING, like a real
 * queue, so the front has to wait for READY.
 */
const mediaAssets = new Map();
let mediaSequence = 0;

const assetUrl = (asset) =>
  asset.status === 'READY' ? `http://localhost:${port}/storage/${asset.id}` : null;
const assetJson = (asset) => ({
  id: asset.id,
  purpose: asset.purpose,
  mimeType: asset.mimeType,
  status: asset.status,
  url: assetUrl(asset),
});

/** `user.profilePictureUrl` follows the linked asset, `null` while processing. */
function withPicture(user) {
  const asset = user.profilePictureId ? mediaAssets.get(user.profilePictureId) : undefined;
  return { ...user, profilePictureUrl: asset ? assetUrl(asset) : null };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'PUT, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

async function storeFile(request, response, id) {
  const asset = mediaAssets.get(id);
  if (!asset) {
    response.writeHead(404, CORS_HEADERS);
    return response.end();
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (asset.owner?.postScenario?.uploadFail) {
    response.writeHead(503, CORS_HEADERS);
    return response.end();
  }
  asset.bytes = Buffer.concat(chunks);
  response.writeHead(200, CORS_HEADERS);
  return response.end();
}

function serveFile(response, id) {
  const asset = mediaAssets.get(id);
  if (!asset?.bytes || asset.status !== 'READY') {
    response.writeHead(404, CORS_HEADERS);
    return response.end();
  }
  response.writeHead(200, { ...CORS_HEADERS, 'Content-Type': asset.mimeType });
  return response.end(asset.bytes);
}

function send(response, status, body) {
  if (status === 204) {
    response.writeHead(204);
    return response.end();
  }
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

function emailTaken(response) {
  return send(response, 422, {
    message: 'Validation failure',
    code: 'E_VALIDATION_ERROR',
    errors: [
      { field: 'email', rule: 'database.unique', message: 'The email has already been taken' },
    ],
  });
}

async function signUp(request, response) {
  let body;
  try {
    body = unsealEnvelopeBody(await readBody(request));
  } catch {
    return send(response, 422, {
      message: 'Envelope criptográfico inválido',
      code: 'E_INVALID_ENCRYPTED_ENVELOPE',
    });
  }
  if (body.email === TAKEN_EMAIL) return emailTaken(response);
  const sub = `e2e-signup-${body.username}`;
  return send(response, 201, {
    data: {
      user: redactUserForWeb({
        ...profileOf(sub).user,
        id: sub,
        email: body.email,
        username: body.username,
      }),
      ...newSession(sub),
    },
  });
}

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A session as the API answers it (backend ADR-0049), with a readable access token. */
function newSession(sub, role = 'MISSIONARY') {
  const now = Math.floor(Date.now() / 1000);
  return {
    accessToken: `${base64url({ alg: 'HS256' })}.${base64url({ sub, role })}.e2e`,
    refreshToken: randomBytes(32).toString('base64url'),
    session: {
      writerEpoch: 'e2e-1',
      sub: randomUUID(),
      fid: randomUUID(),
      contextId: randomUUID(),
      role,
      generation: 0,
      loginAt: now,
      accessExpiresAt: now + 5_400,
      idleExpiresAt: now + 604_800,
      absoluteExpiresAt: now + 7_776_000,
    },
  };
}

function claimsOf(request) {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    return JSON.parse(Buffer.from(header.split('.')[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** The `sub` of a valid bearer token, or null. */
function userOf(request) {
  const sub = claimsOf(request)?.sub;
  return sub && sub !== REVOKED_USER ? sub : null;
}

async function readBody(request) {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const unauthorized = (response) =>
  send(response, 401, { message: 'Session ended', code: 'E_SESSION_ENDED' });

/** Routes that need a session receive the user's profile copy. */
const authenticated = (handler) => async (request, response) => {
  const sub = userOf(request);
  if (!sub) return unauthorized(response);
  return handler(profileOf(sub), await readBody(request), response);
};

const routes = {
  'POST /api/v1/auth/login': async (request, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(await readBody(request));
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    const { login, password } = body;
    const match = typeof login === 'string' ? LOGIN.email.exec(login) : null;
    if (!match || password !== LOGIN.password) {
      return send(response, 400, {
        message: 'Invalid user credentials',
        code: 'E_INVALID_CREDENTIALS',
      });
    }
    const sub = match[1] ? `e2e-login-${match[1]}` : 'e2e-login';
    return send(response, 200, {
      data: {
        user: redactUserForWeb({ ...profileOf(sub).user, id: sub }),
        ...newSession(sub),
      },
    });
  },
  'DELETE /api/v1/auth/logout': (_request, response) => send(response, 204),
  // The BFF asks before giving the browser its anonymous id (backend ADR-0047).
  'POST /api/v1/internal/auth/browser-admission': (_request, response) => send(response, 204),
  // Sign-up (backend `POST /accounts` and `POST /accounts/missionaries`): this
  // address is always taken, so the wizard has a field the API rejects at the end.
  'POST /api/v1/accounts': signUp,
  'POST /api/v1/accounts/missionaries': async (request, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(await readBody(request));
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    if (body.email === TAKEN_EMAIL) return emailTaken(response);
    if (body.identityType === 'CPF' && body.identityDocument === TAKEN_CPF) {
      return send(response, 422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [
          {
            field: 'identityDocument',
            rule: 'database.unique',
            message: 'Este CPF já está cadastrado.',
          },
        ],
      });
    }
    // The account waits for approval: no session comes back.
    const sub = `e2e-signup-${body.username}`;
    const { user, missionary } = profileOf(sub);
    return send(response, 201, {
      data: {
        next: 'await_approval',
        user: redactUserForWeb({ ...user, id: sub, username: body.username }),
        missionary: { ...missionary, status: 'PENDING_APPROVAL', identityDocument: null },
      },
    });
  },
  'GET /api/v1/accounts/username-availability': (request, response) => {
    const username = new URL(request.url ?? '/', 'http://localhost').searchParams.get('username');
    return send(response, 200, { data: { available: true, username, suggestions: [] } });
  },
  'GET /api/v1/faith-communities': searchCatalog('faithCommunities'),
  'GET /api/v1/missionary-agencies': searchCatalog('missionaryAgencies'),
  'POST /api/v1/faith-communities': createCatalogItem('faithCommunities', 'faithCommunity'),
  'POST /api/v1/missionary-agencies': createCatalogItem('missionaryAgencies', 'missionaryAgency'),
  'DELETE /api/v1/auth/sessions': (request, response) => {
    const sub = userOf(request);
    if (!sub) return unauthorized(response);
    return send(response, 204);
  },
  'GET /api/v1/security/envelope-key': (_request, response) =>
    send(response, 200, {
      data: {
        envelopeKey: {
          kid: 'e2e-rsa-v1',
          alg: 'RSA-OAEP-256',
          enc: 'A256GCM',
          spkiSha256: e2ePublicSpkiSha256,
          jwk: e2ePublicJwk,
        },
      },
    }),
  'GET /api/v1/missionaries/donation-settings': (request, response) => {
    const sub = userOf(request);
    if (!sub) return unauthorized(response);
    response.setHeader('Cache-Control', 'no-store, private');
    const settings = donationSettingsOf(sub);
    const clientKey = request.headers['x-client-encryption-key'];
    const data = { donationSettings: redactDonationForWeb(settings) };
    if (typeof clientKey === 'string' && clientKey) {
      data.encryptedPii = sealForClientHeader(
        clientKey,
        {
          pixKey: settings.pix.key,
          agency: settings.bankTransfer.agency,
          accountNumber: settings.bankTransfer.accountNumber,
          holderName: settings.bankTransfer.holderName,
          holderDocument: settings.bankTransfer.holderDocument,
        },
        'missionary.donation_settings.read'
      );
    }
    return send(response, 200, { data });
  },
  'PATCH /api/v1/missionaries/donation-settings': async (request, response) => {
    const sub = userOf(request);
    if (!sub) return unauthorized(response);
    let body;
    try {
      body = unsealEnvelopeBody(await readBody(request));
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    const current = donationSettingsOf(sub);
    if (body.revision !== current.revision) {
      return send(response, 409, {
        message: 'Os dados de doação mudaram desde que você abriu esta tela.',
        code: 'E_DONATION_SETTINGS_STALE',
      });
    }
    const touchesMethods = body.pix !== undefined || body.bankTransfer !== undefined;
    if (touchesMethods && body.currentPassword !== LOGIN.password) {
      return send(response, 400, {
        message: 'A senha atual está incorreta.',
        code: 'E_INVALID_CREDENTIALS',
        errors: [
          {
            field: 'currentPassword',
            rule: 'current_password',
            message: 'A senha atual está incorreta.',
          },
        ],
      });
    }
    current.revision += 1;
    if (body.donationMessage !== undefined) {
      current.donationMessage = body.donationMessage;
    }
    if (body.pix !== undefined) {
      current.pix =
        body.pix === null
          ? { status: 'PENDING', keyType: null, key: null }
          : { status: 'ACTIVE', keyType: body.pix.keyType, key: body.pix.key };
    }
    if (body.bankTransfer !== undefined) {
      current.bankTransfer =
        body.bankTransfer === null
          ? {
              status: 'PENDING',
              bankName: null,
              bankNumber: null,
              agency: null,
              accountNumber: null,
              accountType: null,
              holderName: null,
              holderDocument: null,
            }
          : {
              status: 'ACTIVE',
              bankName: body.bankTransfer.bankName,
              bankNumber: body.bankTransfer.bankNumber,
              agency: body.bankTransfer.agency,
              accountNumber: body.bankTransfer.accountNumber,
              accountType: body.bankTransfer.accountType,
              holderName: body.bankTransfer.holderName,
              holderDocument: body.bankTransfer.holderDocument,
            };
    }
    response.setHeader('Cache-Control', 'no-store, private');
    return send(response, 200, { data: { donationSettings: redactDonationForWeb(current) } });
  },
  'GET /api/v1/account/profile': (request, response) => {
    const sub = userOf(request);
    if (!sub) return unauthorized(response);
    const profile = profileOf(sub);
    const clientKey = request.headers['x-client-encryption-key'];
    const data = {
      ...profile,
      user: redactUserForWeb(withPicture(profile.user)),
      missionary: profile.missionary ? { ...profile.missionary, identityDocument: null } : null,
      workAddress: profile.workAddress
        ? { ...profile.workAddress, zip: null, district: null }
        : null,
    };
    if (typeof clientKey === 'string' && clientKey) {
      data.encryptedPii = sealForClientHeader(
        clientKey,
        {
          email: profile.user.email,
          phoneNumber: profile.user.phoneNumber,
          birthDate: profile.user.birthDate ?? null,
          identityDocument: profile.missionary?.identityDocument ?? null,
          zip: profile.workAddress?.zip ?? null,
          district: profile.workAddress?.district ?? null,
        },
        'account.profile.read'
      );
    }
    response.setHeader('Cache-Control', 'no-store, private');
    return send(response, 200, { data });
  },
  'PATCH /api/v1/account/profile': authenticated((profile, body, response) => {
    if (body.profilePictureId && !mediaAssets.has(body.profilePictureId)) {
      return send(response, 422, {
        message: 'Imagem de perfil informada não existe',
        errors: [{ field: 'profilePictureId', message: 'Imagem de perfil informada não existe' }],
      });
    }
    Object.assign(profile.user, body);
    return send(response, 200, { data: { user: withPicture(profile.user) } });
  }),
  'PATCH /api/v1/account/email': authenticated((profile, rawBody, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(rawBody);
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    if (body.currentPassword !== LOGIN.password) {
      return send(response, 422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [
          {
            field: 'currentPassword',
            rule: 'current_password',
            message: 'The current password is incorrect',
          },
        ],
      });
    }
    if (body.email === TAKEN_EMAIL) return emailTaken(response);
    if (body.email === profile.user.email) {
      return send(response, 422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [
          {
            field: 'email',
            rule: 'same_email',
            message: 'O novo e-mail deve ser diferente do e-mail atual.',
          },
        ],
      });
    }
    profile.user.email = body.email;
    return send(response, 200, { data: { user: redactUserForWeb(withPicture(profile.user)) } });
  }),
  'PATCH /api/v1/account/password': authenticated((_profile, rawBody, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(rawBody);
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    if (body.currentPassword !== LOGIN.password) {
      return send(response, 422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [
          {
            field: 'currentPassword',
            rule: 'current_password',
            message: 'The current password is incorrect',
          },
        ],
      });
    }
    return send(response, 200, { message: 'Password changed successfully' });
  }),
  // RF 15.5: a missionary is deactivated (soft delete), a supporter deleted.
  'DELETE /api/v1/account': authenticated((profile, rawBody, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(rawBody);
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    if (body.currentPassword !== LOGIN.password) {
      return send(response, 422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [
          {
            field: 'currentPassword',
            rule: 'current_password',
            message: 'The current password is incorrect',
          },
        ],
      });
    }
    const closure = profile.user.role === 'SUPPORTER' ? 'DELETED' : 'DEACTIVATED';
    return send(response, 200, { data: { closure } });
  }),
  'POST /api/v1/auth/forgot-password': async (request, response) => {
    try {
      unsealEnvelopeBody(await readBody(request));
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    return send(response, 200, {
      message:
        'Se o email informado estiver cadastrado, você receberá instruções de redefinição de senha.',
    });
  },
  'PATCH /api/v1/auth/reset-password': async (request, response) => {
    try {
      unsealEnvelopeBody(await readBody(request));
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    return send(response, 200, { message: 'Senha redefinida com sucesso.' });
  },
  'POST /api/v1/media-assets/uploads': authenticated((profile, body, response) => {
    if (
      body.purpose === 'POST_IMAGE' &&
      (!['image/jpeg', 'image/png', 'image/webp'].includes(body.mimeType) ||
        body.fileSizeBytes <= 0 ||
        body.fileSizeBytes > 10 * 1024 * 1024)
    )
      return send(response, 422, { code: 'E_VALIDATION_ERROR', message: 'Imagem inválida' });
    mediaSequence += 1;
    const id = `019a0000-0000-7000-8000-${String(mediaSequence).padStart(12, '0')}`;
    const asset = {
      id,
      purpose: body.purpose,
      mimeType: body.mimeType,
      status: 'PENDING_UPLOAD',
      owner: profile,
    };
    if (body.purpose === 'POST_IMAGE') {
      profile.postUploads = (profile.postUploads ?? 0) + 1;
    }
    mediaAssets.set(id, asset);
    return send(response, 200, {
      data: {
        mediaAsset: assetJson(asset),
        upload: {
          url: `http://localhost:${port}/storage/${id}`,
          method: 'PUT',
          headers: { 'Content-Type': body.mimeType, 'Content-Length': String(body.fileSizeBytes) },
        },
      },
    });
  }),
  'PATCH /api/v1/missionaries/profile': authenticated((profile, body, response) => {
    Object.assign(profile.missionary, body);
    return send(response, 200, { data: { missionary: profile.missionary } });
  }),
  'PATCH /api/v1/missionaries/about': authenticated((profile, rawBody, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(rawBody);
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    const { workAddress, ...about } = body;
    Object.assign(profile.missionary, about);
    if (workAddress) profile.workAddress = { ...workAddress };
    // The link carries the catalog item's name, like the backend (JOCUM if unknown).
    const linked = (kind, id, fallback) => {
      const item = catalogs[kind].find((entry) => entry.id === id);
      return { id, name: item?.name ?? fallback };
    };
    if (about.missionaryAgencyId) {
      profile.missionaryAgency = linked('missionaryAgencies', about.missionaryAgencyId, 'JOCUM');
    }
    if (about.faithCommunityId) {
      profile.faithCommunity = linked(
        'faithCommunities',
        about.faithCommunityId,
        'Igreja Batista Central'
      );
    } else if (about.faithCommunityId === null) {
      profile.faithCommunity = null;
    }
    return send(response, 200, {
      data: {
        missionary: { ...profile.missionary, identityDocument: null },
        workAddress: profile.workAddress
          ? { ...profile.workAddress, zip: null, district: null }
          : null,
        missionaryAgency: profile.missionaryAgency,
        faithCommunity: profile.faithCommunity,
      },
    });
  }),
  'PATCH /api/v1/missionaries/work-address': authenticated((profile, rawBody, response) => {
    let body;
    try {
      body = unsealEnvelopeBody(rawBody);
    } catch {
      return send(response, 422, {
        message: 'Envelope criptográfico inválido',
        code: 'E_INVALID_ENCRYPTED_ENVELOPE',
      });
    }
    profile.workAddress = { ...body };
    return send(response, 200, { data: { workAddress: profile.workAddress } });
  }),
};

/** The anonymous public profile (backend ADR-0036) of the fixture missionary. */
function publicProfile() {
  const { user, missionary, workAddress, missionaryAgency, faithCommunity } = missionaryProfile;
  return {
    id: PUBLIC_MISSIONARY_USER_ID,
    username: user.username,
    fullName: user.fullName,
    biography: user.biography,
    role: user.role,
    missionaryAgency,
    faithCommunity,
    about: {
      aboutMe: missionary.aboutMe,
      missionStorySummary: missionary.missionStorySummary,
      originLocation: missionary.originLocation,
      prayerRequest: missionary.prayerRequest,
      lifeVerse: missionary.lifeVerse,
    },
    workLocation: {
      city: workAddress.city,
      state: workAddress.state,
      country: workAddress.country,
    },
    followersCount: 12,
    followingCount: 3,
    contact: {
      publicEmail: missionary.publicEmail,
      publicPhone: missionary.publicPhone,
      publicPhoneIsWhatsapp: true,
    },
  };
}

function postUuid() {
  const timestamp = Date.now().toString(16).padStart(12, '0');
  const random = randomUUID();
  return `${timestamp.slice(0, 8)}-${timestamp.slice(8)}-7${random.slice(15)}`;
}

/** Stateful post contract: only actual HTTP mutations change these collections. */
const postsByUser = new Map();
const postRequests = new Map();
const FOREIGN_MISSIONARY = '019a0000-0000-7000-8000-000000000fff';
const POST_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function postsOf(sub) {
  if (!postsByUser.has(sub)) postsByUser.set(sub, []);
  return postsByUser.get(sub);
}
function postJson(post) {
  return {
    ...post,
    images: post.images.map((entry) => {
      const asset = mediaAssets.get(entry.imageAssetId);
      if (asset?.status === 'PROCESSING') {
        if (asset.pendingReads > 0) asset.pendingReads -= 1;
        else asset.status = asset.failing ? 'FAILED' : 'READY';
      }
      return { ...entry, image: asset ? assetJson(asset) : entry.image };
    }),
  };
}
async function handlePosts(request, response, path) {
  const sub = userOf(request);
  if (!sub) return unauthorized(response);
  const profile = profileOf(sub);
  const posts = postsOf(sub);
  const id = path.split('/')[4];
  const post = posts.find((entry) => entry.id === id);
  const url = new URL(request.url, 'http://localhost');
  if (id && !POST_UUID.test(id))
    return send(response, 422, { code: 'E_VALIDATION_ERROR', message: 'Identificador inválido' });
  if (request.method === 'GET') {
    if (id)
      return post
        ? send(response, 200, { data: { post: postJson(post) } })
        : send(response, 404, { code: 'E_POST_NOT_FOUND', message: 'Postagem não encontrada' });
    const limit = Number(url.searchParams.get('limit') ?? 20);
    if (limit < 1 || limit > 20) return send(response, 422, { code: 'E_VALIDATION_ERROR' });
    const owner = url.searchParams.get('missionaryId');
    if (owner && !POST_UUID.test(owner))
      return send(response, 422, { code: 'E_VALIDATION_ERROR', message: 'Identificador inválido' });
    let visible = posts.filter((entry) => !owner || entry.missionaryId === owner).toReversed();
    const cursor = url.searchParams.get('cursor');
    if (cursor) {
      let position;
      try {
        position = JSON.parse(Buffer.from(cursor, 'base64url').toString());
      } catch {
        return send(response, 422, { code: 'E_INVALID_CURSOR', message: 'Cursor inválido' });
      }
      visible = visible.slice(visible.findIndex((entry) => entry.id === position.id) + 1);
    }
    const page = visible.slice(0, limit);
    return send(response, 200, {
      data: { posts: page.map(postJson) },
      meta: {
        hasMore: visible.length > limit,
        nextCursor:
          visible.length > limit
            ? Buffer.from(
                JSON.stringify({ v: page.at(-1).createdAt, id: page.at(-1).id })
              ).toString('base64url')
            : null,
      },
    });
  }
  const body = await readBody(request);
  const log = postRequests.get(sub) ?? [];
  log.push({ method: request.method, id, body });
  postRequests.set(sub, log);
  const scenario = profile.postScenario ?? {};
  if (scenario.error)
    return send(response, scenario.error, {
      code:
        scenario.error === 403
          ? 'E_POST_FORBIDDEN'
          : scenario.error === 409
            ? 'E_OTHER_CONFLICT'
            : 'E_VALIDATION_ERROR',
      message: `Erro de postagem ${scenario.error}`,
    });
  if (id && !post)
    return send(response, 404, { code: 'E_POST_NOT_FOUND', message: 'Postagem não encontrada' });
  if (post && post.missionaryId !== profile.missionary.id)
    return send(response, 403, {
      code: 'E_POST_FORBIDDEN',
      message: 'Postagem de outro missionário',
    });
  if (request.method === 'DELETE') {
    posts.splice(posts.indexOf(post), 1);
    return send(response, 200, { message: 'Postagem removida com sucesso' });
  }
  const ids = body.imageAssetIds ?? post?.images.map((image) => image.imageAssetId) ?? [];
  if (
    ((request.method === 'POST' || body.content !== undefined) &&
      (typeof body.content !== 'string' || !body.content.trim() || body.content.length > 5000)) ||
    ids.length > 3 ||
    ids.some((assetId) => !POST_UUID.test(assetId)) ||
    new Set(ids).size !== ids.length
  )
    return send(response, 422, { code: 'E_VALIDATION_ERROR', message: 'Postagem inválida' });
  for (const assetId of ids) {
    const asset = mediaAssets.get(assetId);
    const held = post?.images.some((entry) => entry.imageAssetId === assetId);
    if (
      !held &&
      (!asset ||
        asset.owner !== profile ||
        asset.purpose !== 'POST_IMAGE' ||
        !['PROCESSING', 'READY'].includes(asset.status) ||
        !asset.bytes)
    )
      return send(response, 422, {
        code: 'E_MEDIA_ASSET_NOT_ATTACHABLE',
        message: 'Imagem não confirmada',
      });
  }
  const currentCount = posts
    .filter((entry) => entry.missionaryId === profile.missionary.id)
    .reduce((sum, entry) => sum + entry.images.length, 0);
  const overflow = currentCount - (post?.images.length ?? 0) + ids.length - 50;
  if (overflow > 0 && !body.replaceOldestImages)
    return send(response, 409, {
      code: 'E_POST_IMAGE_LIMIT_REACHED',
      message: 'Limite de 50 imagens atingido',
    });
  if (overflow > 0) {
    let remaining = overflow;
    for (const old of posts) {
      if (old.missionaryId !== profile.missionary.id) continue;
      old.images = old.images.filter((image) => {
        if (remaining > 0 && !ids.includes(image.imageAssetId)) {
          remaining -= 1;
          return false;
        }
        return true;
      });
    }
  }
  const images = ids.map((imageAssetId, order) => ({
    id: post?.images.find((image) => image.imageAssetId === imageAssetId)?.id ?? postUuid(),
    order,
    imageAssetId,
    createdAt: new Date().toISOString(),
    image: assetJson(mediaAssets.get(imageAssetId)),
  }));
  if (post) {
    Object.assign(post, {
      content: body.content ?? post.content,
      highlightLink: body.highlightLink === undefined ? post.highlightLink : body.highlightLink,
      images,
    });
    return send(response, 200, { data: { post: postJson(post) } });
  }
  const created = {
    id: postUuid(),
    content: body.content.trim(),
    highlightLink: body.highlightLink ?? null,
    slug: postUuid(),
    missionaryId: profile.missionary.id,
    images,
    createdAt: new Date().toISOString(),
  };
  posts.push(created);
  return send(response, 200, { data: { post: postJson(created) } });
}

/** Explicit test fixtures; never intercept a mutation to manufacture a success. */
async function postTestControl(request, response, sub) {
  const profile = profileOf(sub);
  if (request.method === 'POST') {
    const config = await readBody(request);
    profile.postScenario = config;
    if (config.seedImages || config.seedPosts || config.foreign) {
      const posts = postsOf(sub);
      for (let i = 0; i < (config.seedPosts ?? Math.ceil((config.seedImages ?? 0) / 3)); i++) {
        const images = [];
        for (let n = 0; n < Math.min(3, (config.seedImages ?? 0) - i * 3); n++) {
          const id = postUuid();
          const asset = {
            id,
            bytes: Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
              'base64'
            ),
            owner: profile,
            purpose: 'POST_IMAGE',
            mimeType: 'image/png',
            status: 'READY',
          };
          mediaAssets.set(id, asset);
          images.push({
            id: postUuid(),
            imageAssetId: id,
            image: assetJson(asset),
            order: n,
            createdAt: new Date().toISOString(),
          });
        }
        posts.push({
          id: postUuid(),
          missionaryId: profile.missionary.id,
          content: `Texto preservado ${i + 1}`,
          highlightLink: null,
          slug: postUuid(),
          createdAt: new Date().toISOString(),
          images,
        });
      }
      if (config.foreign)
        posts.push({
          id: postUuid(),
          missionaryId: FOREIGN_MISSIONARY,
          content: 'Publicação de outro missionário',
          highlightLink: null,
          slug: 'foreign',
          images: [],
          createdAt: new Date().toISOString(),
        });
    }
  }
  return send(response, 200, {
    posts: postsOf(sub),
    requests: postRequests.get(sub) ?? [],
    uploads: profile.postUploads ?? 0,
  });
}

const PUBLIC_PROFILE = /^\/api\/v1\/public\/missionaries\/([^/]+)$/;
const PUBLIC_DONATION = /^\/api\/v1\/public\/missionaries\/([^/]+)\/donation$/;

/** The fixture missionary's impact project, as the public listing returns it. */
const PUBLIC_IMPACT_PROJECT = {
  id: '018f0000-0000-7000-8000-0000000000aa',
  missionaryId: 'e2e-missionary',
  title: 'Escola Esperança na Comunidade',
  description: 'Construção de uma escola cristã para as crianças da comunidade.',
  videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
  coverImageAssetId: '018f0000-0000-7000-8000-0000000000ab',
  coverImage: {
    id: '018f0000-0000-7000-8000-0000000000ab',
    status: 'READY',
    url: '/images/projects/projeto-impacto.jpg',
  },
};
/** The fixture missionary's user id, as the public profile shows it: the target of follow. */
const PUBLIC_MISSIONARY_USER_ID = '019a0000-0000-7000-8000-0000000000e1';

/** The fixture missionary's public posts (RF 1.4), with real likes and follows per user. */
const PUBLIC_POSTS = [
  {
    id: '019a0000-0000-7000-8000-0000000000f1',
    missionaryId: '019a0000-0000-7000-8000-000000000002',
    content: 'Inauguramos a sala de leitura da escola. Obrigado pelas orações!',
    highlightLink: null,
    slug: 'sala-de-leitura',
    createdAt: '2026-12-10T12:00:00.000Z',
    images: [],
    baseLikes: 3,
  },
  {
    id: '019a0000-0000-7000-8000-0000000000f2',
    missionaryId: '019a0000-0000-7000-8000-000000000002',
    content: 'Pedido de oração: a equipe viaja para a aldeia nesta semana.',
    highlightLink: null,
    slug: 'pedido-de-oracao',
    createdAt: '2026-12-05T12:00:00.000Z',
    images: [],
    baseLikes: 0,
  },
];
/** post id → users who liked it; user id → followed user ids. */
const likers = new Map(PUBLIC_POSTS.map((post) => [post.id, new Set()]));
const followers = new Set();

function publicPostJson({ baseLikes, ...post }, sub) {
  const liked = likers.get(post.id);
  return { ...post, likesCount: baseLikes + liked.size, isLiked: Boolean(sub && liked.has(sub)) };
}

const POST_LIKE = /^\/api\/v1\/posts\/([^/]+)\/like$/;
const USER_FOLLOW = /^\/api\/v1\/users\/([^/]+)\/follow$/;

/** Answers an anonymous or member read of one missionary's posts (`?username=`); false when not one. */
function publicPostsRead(request, response, path) {
  if (request.method !== 'GET' || path !== '/api/v1/posts') return false;
  const username = new URL(request.url ?? '/', 'http://localhost').searchParams
    .get('username')
    ?.toLowerCase();
  if (!username) return false;
  const sub = userOf(request);
  const posts =
    username === missionaryProfile.user.username.toLowerCase()
      ? PUBLIC_POSTS.map((post) => publicPostJson(post, sub))
      : [];
  send(response, 200, { data: { posts }, meta: { nextCursor: null, hasMore: false } });
  return true;
}

function postLike(request, response, id) {
  const sub = userOf(request);
  if (!sub) return unauthorized(response);
  const liked = likers.get(id);
  if (!liked)
    return send(response, 404, { code: 'E_POST_NOT_FOUND', message: 'Postagem não encontrada' });
  if (request.method === 'POST') liked.add(sub);
  else liked.delete(sub);
  const post = PUBLIC_POSTS.find((entry) => entry.id === id);
  return send(response, 200, {
    data: { like: { liked: liked.has(sub), likesCount: post.baseLikes + liked.size } },
  });
}

function userFollow(request, response, id) {
  const claims = claimsOf(request);
  const sub = userOf(request);
  if (!sub) return unauthorized(response);
  if (id !== PUBLIC_MISSIONARY_USER_ID)
    return send(response, 404, { code: 'E_USER_NOT_FOUND', message: 'Usuário não encontrado' });
  if (request.method !== 'GET' && claims?.role === 'ADMIN')
    return send(response, 403, {
      message: 'Somente apoiadores e missionários podem seguir perfis',
    });
  if (request.method === 'POST') followers.add(sub);
  if (request.method === 'DELETE') followers.delete(sub);
  return send(response, 200, {
    data: { follow: { following: followers.has(sub), followersCount: 12 + followers.size } },
  });
}

/** Who waits for approval: enough for a second page. */
const PENDING_MISSIONARIES = Array.from({ length: 22 }, (_, index) => ({
  id: `019a0000-0000-7000-8000-0000000001${String(index).padStart(2, '0')}`,
  fullName: index === 0 ? 'Ana Carolina Silva' : `Missionário Pendente ${index + 1}`,
  username: index === 0 ? 'ana.silva' : `pendente.${index + 1}`,
  agency: { id: '019a0000-0000-7000-8000-0000000000a1', name: 'Agência Esperança' },
  createdAt: new Date(Date.UTC(2026, 11, 30, 1, 30) - index * 3_600_000).toISOString(),
}));
/** administrator → ids that person approved, so tests that run together stay apart. */
const approvals = new Map();
const APPROVAL = /^\/api\/v1\/admin\/missionaries\/([^/]+)\/approve$/;

/** Answers the administrator's list and approvals; false when the request is not one of them. */
function adminMissionaries(request, response, path) {
  const approval = request.method === 'POST' && APPROVAL.exec(path);
  if (!approval && !(request.method === 'GET' && path === '/api/v1/admin/missionaries'))
    return false;
  const sub = userOf(request);
  if (!sub) unauthorized(response);
  else if (claimsOf(request)?.role !== 'ADMIN')
    send(response, 403, { message: 'Acesso negado', code: 'E_AUTHORIZATION_FAILURE' });
  else {
    const approved = approvals.get(sub) ?? new Set();
    approvals.set(sub, approved);
    if (!approval) listPendingMissionaries(request, response, { sub, approved });
    else
      approveMissionary(request, response, { id: approval[1], approved }).catch((error) => {
        console.error(error);
        send(response, 500, { message: 'Approval mock failure' });
      });
  }
  return true;
}

function listPendingMissionaries(request, response, { sub, approved }) {
  // An account with this name has nobody waiting.
  const waiting = sub.startsWith('e2e-admin-empty')
    ? []
    : PENDING_MISSIONARIES.filter(({ id }) => !approved.has(id));
  const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
  const start = Number(query.get('cursor') ?? 0);
  const end = start + Number(query.get('limit') ?? 20);
  const hasMore = end < waiting.length;
  send(response, 200, {
    data: { missionaries: waiting.slice(start, end) },
    meta: { nextCursor: hasMore ? String(end) : null, hasMore },
  });
}

async function approveMissionary(request, response, { id, approved }) {
  const body = unsealEnvelopeBody(await readBody(request));
  if (body.missionaryId !== id)
    return send(response, 422, {
      message: 'A confirmação é de outro cadastro.',
      code: 'E_INVALID_ENCRYPTED_ENVELOPE',
    });
  if (body.currentPassword !== LOGIN.password)
    return send(response, 422, {
      message: 'Validation failure',
      code: 'E_VALIDATION_ERROR',
      errors: [
        {
          field: 'currentPassword',
          rule: 'current_password',
          message: 'The current password is incorrect',
        },
      ],
    });
  approved.add(id);
  return send(response, 204);
}

const STORAGE = /^\/storage\/([^/]+)$/;
const MEDIA_ASSET = /^\/api\/v1\/media-assets\/([^/]+)$/;
const MEDIA_COMPLETION = /^\/api\/v1\/media-assets\/([^/]+)\/completion$/;
const FAITH_COMMUNITY = /^\/api\/v1\/faith-communities\/([^/]+)$/;

const server = createServer((request, response) => {
  // Signed-in reads have their own routes (`/viewer/posts`), which refuse visitors.
  const requested = new URL(request.url ?? '/', 'http://localhost').pathname;
  const viewer = requested.startsWith('/api/v1/viewer/');
  if (viewer && !userOf(request)) return unauthorized(response);
  if (!viewer && /^\/api\/v1\/(posts|impact-projects)/.test(requested) && request.method === 'GET')
    delete request.headers.authorization;
  const path = requested.replace('/viewer/', '/');
  if (path.startsWith('/__test/posts/'))
    return postTestControl(
      request,
      response,
      decodeURIComponent(path.slice('/__test/posts/'.length))
    );
  const likeMatch = POST_LIKE.exec(path);
  if (likeMatch && ['POST', 'DELETE'].includes(request.method ?? ''))
    return postLike(request, response, decodeURIComponent(likeMatch[1]));
  const followMatch = USER_FOLLOW.exec(path);
  if (followMatch) return userFollow(request, response, decodeURIComponent(followMatch[1]));
  if (publicPostsRead(request, response, path)) return;
  if (adminMissionaries(request, response, path)) return;
  if (/^\/api\/v1\/posts(?:\/[^/]+)?$/.test(path))
    return handlePosts(request, response, path).catch((error) => {
      console.error(error);
      send(response, 500, { message: 'Post mock failure' });
    });
  if (path === '/health') return send(response, 200, { ok: true });

  const publicDonationMatch = request.method === 'GET' && PUBLIC_DONATION.exec(path);
  if (publicDonationMatch) {
    response.setHeader('Cache-Control', 'no-store, private');
    return decodeURIComponent(publicDonationMatch[1]).toLowerCase() ===
      missionaryProfile.user.username.toLowerCase()
      ? send(response, 200, {
          data: { donation: publicDonationFor(defaultDonationSettings()) },
        })
      : send(response, 404, {
          message: 'Missionary profile not found',
          code: 'E_MISSIONARY_PROFILE_NOT_FOUND',
        });
  }

  const publicMatch = request.method === 'GET' && PUBLIC_PROFILE.exec(path);
  if (publicMatch) {
    // Only the fixture missionary is approved and active; the rest get the same 404.
    return decodeURIComponent(publicMatch[1]) === missionaryProfile.user.username
      ? send(response, 200, { data: { missionary: publicProfile() } })
      : send(response, 404, {
          message: 'Missionary profile not found',
          code: 'E_MISSIONARY_PROFILE_NOT_FOUND',
        });
  }

  // RF 9.3: the public project listing, read anonymously by the profile pages.
  if (request.method === 'GET' && path === '/api/v1/impact-projects') {
    const params = new URL(request.url ?? '/', 'http://localhost').searchParams;
    const username = params.get('username')?.toLowerCase();
    if (username && !request.headers.authorization) {
      const projects =
        username === missionaryProfile.user.username.toLowerCase() ? [PUBLIC_IMPACT_PROJECT] : [];
      return send(response, 200, {
        data: { impactProjects: projects },
        meta: { nextCursor: null, hasMore: false },
      });
    }
  }

  const storageMatch = STORAGE.exec(path);
  if (storageMatch) {
    const id = decodeURIComponent(storageMatch[1]);
    if (request.method === 'OPTIONS') {
      response.writeHead(204, CORS_HEADERS);
      return response.end();
    }
    if (request.method === 'PUT') return storeFile(request, response, id);
    if (request.method === 'GET') return serveFile(response, id);
  }

  if (request.method === 'POST' && path === '/api/v1/reports') {
    const sub = userOf(request);
    if (!sub) return unauthorized(response);
    // Users of their own keep the failure/duplicate cases away from the other specs.
    if (sub.startsWith('e2e-report-fail')) return send(response, 500, { message: 'Falha' });
    if (sub.startsWith('e2e-report-dup')) {
      return send(response, 409, { message: 'Já denunciado', code: 'E_ALREADY_REPORTED' });
    }
    return send(response, 201, { data: {} });
  }

  const completionMatch = request.method === 'POST' && MEDIA_COMPLETION.exec(path);
  if (completionMatch) {
    const sub = userOf(request);
    if (!sub) return unauthorized(response);
    const asset = mediaAssets.get(decodeURIComponent(completionMatch[1]));
    if (!asset?.bytes) return send(response, 404, { message: 'Arquivo não encontrado' });
    asset.status = 'PROCESSING';
    asset.pendingReads = 1;
    asset.failing = failsPhotoProcessing(sub);
    return send(response, 202, { data: { mediaAsset: assetJson(asset) } });
  }

  const mediaMatch = request.method === 'GET' && MEDIA_ASSET.exec(path);
  if (mediaMatch) {
    if (!userOf(request)) return unauthorized(response);
    const asset = mediaAssets.get(decodeURIComponent(mediaMatch[1]));
    if (!asset) return send(response, 404, { message: 'Arquivo não encontrado' });
    // The "worker" finishes after one PROCESSING answer.
    if (asset.status === 'PROCESSING') {
      if (asset.pendingReads > 0) asset.pendingReads -= 1;
      else asset.status = asset.failing ? 'FAILED' : 'READY';
    }
    return send(response, 200, { data: { mediaAsset: assetJson(asset) } });
  }

  const faithCommunityMatch = FAITH_COMMUNITY.exec(path);
  if (faithCommunityMatch) {
    const id = decodeURIComponent(faithCommunityMatch[1]);
    const community = catalogs.faithCommunities.find((entry) => entry.id === id);
    if (request.method === 'GET') {
      return community
        ? send(response, 200, { data: { faithCommunity: community } })
        : send(response, 404, {
            message: 'Comunidade de fé não encontrada',
            code: 'E_FAITH_COMMUNITY_NOT_FOUND',
          });
    }
    if (request.method === 'PATCH') {
      return authenticated((profile, body, res) => {
        if (!community) {
          return send(res, 404, {
            message: 'Comunidade de fé não encontrada',
            code: 'E_FAITH_COMMUNITY_NOT_FOUND',
          });
        }
        Object.assign(community, body);
        if (profile.faithCommunity?.id === community.id) {
          profile.faithCommunity = { id: community.id, name: community.name };
        }
        return send(res, 200, { data: { faithCommunity: community } });
      })(request, response);
    }
  }

  const handler = routes[`${request.method} ${path}`];
  if (handler) {
    return Promise.resolve(handler(request, response)).catch((error) => {
      console.error('[mock-api]', error);
      send(response, 500, { message: 'Mock API error' });
    });
  }

  return send(response, 404, {
    message: `Cannot ${request.method}:${path}`,
    code: 'E_ROUTE_NOT_FOUND',
  });
});

server.listen(port, () => {
  console.log(`[mock-api] listening on http://localhost:${port}`);
});
