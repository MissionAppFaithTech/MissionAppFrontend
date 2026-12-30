import { z } from 'zod';
import { PROFILE_PICTURE_MAX_BYTES, PROFILE_PICTURE_MIME_TYPES } from '@/lib/profilePicture';
import { BIO_MAX_LENGTH } from '@/schemas/profile.schema';

/**
 * Input of the Server Actions (ADR-0006). They are public POST endpoints, so
 * every input is validated on the server too, with the backend's limits.
 *
 * Confidential fields (email, phoneNumber, password, identityDocument,
 * birthDate, workAddress.zip, workAddress.district) are NEVER accepted in
 * plaintext at the BFF boundary — they arrive sealed inside `encryptedEnvelope`
 * (backend ADR-0046).
 */

// Messages reach the UI as `fieldErrors`: keep them in Portuguese.
z.config(z.locales.pt());

const E164 = /^\+[1-9]\d{1,14}$/;
const username = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9_]+$/);

const encryptedEnvelope = z.string().min(20, 'Envelope criptografado inválido.');

export const sealedEnvelopeInputSchema = z.strictObject({
  encryptedEnvelope,
});

/** Sign-out of the session this browser had, signed by its key and sent with the new entry. */
const farewell = z.strictObject({
  body: z.string().max(1024),
  headers: z.record(z.string(), z.string().max(1024)),
});
export type Farewell = z.output<typeof farewell>;

/** What every request that opens a session carries (ADR-0012). */
const entry = {
  /** Read by the signature check, which refuses anything but a P-256 key. */
  publicKey: z.unknown(),
  farewell: farewell.optional(),
};

/** Older sessions of the same person that the page saw, to be removed from this browser. */
export const reconcileInputSchema = z.strictObject({
  older: z
    .array(z.strictObject({ contextId: z.uuid(), farewell: farewell.optional() }))
    .min(1)
    .max(5),
});

export const loginInputSchema = z.strictObject({ ...entry, encryptedEnvelope });

export const forgotPasswordInputSchema = sealedEnvelopeInputSchema;

export const resetPasswordInputSchema = sealedEnvelopeInputSchema;

const signupPublicFields = {
  fullName: z.string().trim().min(1).max(255),
  username,
  gender: z.enum(['MALE', 'FEMALE']),
  encryptedEnvelope,
};

export const signupInputSchema = z.strictObject({ ...entry, ...signupPublicFields });

export const updateAccountProfileInputSchema = z.object({
  fullName: z.string().trim().min(1).max(255).optional(),
  username: username.optional(),
  /** `null` clears the mini-bio. */
  biography: z.string().trim().max(BIO_MAX_LENGTH).nullable().optional(),
  /** Confirmed `PROFILE_PICTURE` media asset; `null` removes the photo. */
  profilePictureId: z.uuid().nullable().optional(),
  /** `null` unlinks the faith community from the user account. */
  faithCommunityId: z.uuid().nullable().optional(),
});

export const updatePublicContactsInputSchema = z.object({
  /** `null` removes the public contact. */
  publicEmail: z.email().max(254).nullable().optional(),
  publicPhone: z.string().regex(E164).nullable().optional(),
  publicPhoneIsWhatsapp: z.boolean().optional(),
  donationMessage: z.string().trim().max(5000).nullable().optional(),
});

const required = (max: number) => z.string().trim().min(1).max(max);

/**
 * Public portion of `workAddress`: `zip` and `district` travel exclusively
 * inside `encryptedEnvelope` (deep-merged on the backend).
 */
export const publicWorkAddressInputSchema = z.strictObject({
  city: required(255),
  state: required(255),
  country: required(255),
});

/** Optional text; `null` clears the field (backend `.nullable()`). */
const longText = z.string().trim().max(5000).nullable().optional();
const shortText = z.string().trim().min(1).max(255).nullable().optional();

export const updateAboutInputSchema = z
  .strictObject({
    aboutMe: longText,
    missionStorySummary: longText,
    originLocation: shortText,
    prayerRequest: longText,
    lifeVerse: shortText,
    /** `null` unlinks the faith community. */
    faithCommunityId: z.uuid().nullable().optional(),
    /** Replaces the agency; it cannot be cleared (the column is NOT NULL). */
    missionaryAgencyId: z.uuid().optional(),
    /** Public location fields; confidential `zip`/`district` ride in `encryptedEnvelope`. */
    workAddress: publicWorkAddressInputSchema.optional(),
    encryptedEnvelope: encryptedEnvelope.optional(),
  })
  .refine((data) => !data.workAddress || Boolean(data.encryptedEnvelope), {
    message: 'Envelope criptografado obrigatório para atualizar o local de atuação.',
    path: ['encryptedEnvelope'],
  });

const catalogItemFields = {
  name: z.string().trim().min(1).max(255),
  phoneNumber: z.string().trim().optional(),
  addressLine1: z.string().trim().optional(),
  addressLine2: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  country: z.string().trim().optional(),
  postalCode: z.string().trim().optional(),
  website: z.string().trim().optional(),
};

const pastorFields = {
  pastorName: z.string().trim().min(1).max(255).optional(),
  pastorPhone: z.string().regex(E164).optional(),
};

/** The backend stores the pastor by name: a phone alone is rejected (422 on `pastorName`). */
const pastorNameWithPhone = (data: { pastorName?: string; pastorPhone?: string }) =>
  !data.pastorPhone || Boolean(data.pastorName);
const PASTOR_NAME_REQUIRED = {
  message: 'Informe o nome do pastor junto com o telefone',
  path: ['pastorName'],
};

/** Faith community (or any catalog item with a pastor). */
export const createCatalogItemInputSchema = z
  .object({ ...catalogItemFields, ...pastorFields })
  .refine(pastorNameWithPhone, PASTOR_NAME_REQUIRED);

export const faithCommunityIdSchema = z.uuid();

const updatePastorFields = {
  pastorName: z.string().trim().min(1).max(255).nullable().optional(),
  pastorPhone: z.string().regex(E164).nullable().optional(),
};

export const updateFaithCommunityInputSchema = z
  .object({ ...catalogItemFields, ...updatePastorFields })
  .refine((data) => !data.pastorPhone || Boolean(data.pastorName), PASTOR_NAME_REQUIRED);

/** Agencies have no pastor: zod strips those fields. */
export const createMissionaryAgencyInputSchema = z.object(catalogItemFields);
const missionaryAgencyInput = createMissionaryAgencyInputSchema;
const faithCommunityInput = z
  .object({ ...catalogItemFields, ...pastorFields })
  .refine(pastorNameWithPhone, PASTOR_NAME_REQUIRED);

/**
 * `POST /accounts/missionaries`: public fields + `encryptedEnvelope` sealing
 * `email`, `phoneNumber`, `password`, `passwordConfirmation`, `birthDate`,
 * `identityDocument`.
 */
export const missionarySignupInputSchema = z
  .strictObject({
    ...signupPublicFields,
    identityType: z.enum(['CPF', 'PASSPORT']).optional(),
    aboutMe: z.string().trim().max(5000).optional(),
    missionaryAgencyId: z.uuid().optional(),
    missionaryAgency: missionaryAgencyInput.optional(),
    faithCommunityId: z.uuid().optional(),
    faithCommunity: faithCommunityInput.optional(),
  })
  .refine((data) => Boolean(data.missionaryAgencyId) !== Boolean(data.missionaryAgency), {
    message: 'Selecione uma agência missionária ou cadastre uma nova',
    path: ['missionaryAgencyId'],
  })
  .refine((data) => !(data.faithCommunityId && data.faithCommunity), {
    message: 'Selecione uma comunidade de fé ou cadastre uma nova, não as duas',
    path: ['faithCommunityId'],
  });

export const closeAccountEnvelopeInputSchema = z
  .strictObject({
    role: z.enum(['missionary', 'supporter']),
    confirmation: z.string().optional(),
    encryptedEnvelope,
  })
  .superRefine((data, ctx) => {
    if (data.role === 'supporter' && (data.confirmation ?? '').trim() !== 'EXCLUIR') {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmation'],
        message: 'Digite EXCLUIR para confirmar a exclusão permanente.',
      });
    }
  });

export const profilePictureUploadInputSchema = z.object({
  mimeType: z.enum(PROFILE_PICTURE_MIME_TYPES),
  fileSizeBytes: z.number().int().min(1).max(PROFILE_PICTURE_MAX_BYTES),
});

export const mediaAssetIdSchema = z.uuid();

/** A report (RF 16): one reason, plus a free text (up to 250 words) for "other". */
export const reportInputSchema = z
  .object({
    targetType: z.enum(['profile', 'project', 'post']),
    targetId: z.string().trim().min(1).max(128),
    reason: z.enum(['false_content', 'spam', 'hate_violence', 'harassment', 'other']),
    details: z.string().trim().max(5000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reason !== 'other') return;
    const words = value.details ? value.details.split(/\s+/).length : 0;
    if (words === 0) {
      ctx.addIssue({ code: 'custom', path: ['details'], message: 'Escreva a razão da denúncia' });
    } else if (words > 250) {
      ctx.addIssue({
        code: 'custom',
        path: ['details'],
        message: 'A razão deve ter no máximo 250 palavras',
      });
    }
  });
