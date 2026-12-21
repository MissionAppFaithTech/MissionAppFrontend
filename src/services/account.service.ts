import type { AuthUser } from '@/lib/api/auth-response';
import type { Gender } from '@/forms/register/types';
import {
  registerAccountAction,
  registerMissionaryAction,
  type MissionarySignupInput,
} from '@/app/actions/account';
import { callAction } from '@/lib/api/callAction';
import { callSealedAction } from '@/lib/crypto/sealedClient';

export type SignupPayload = {
  fullName: string;
  username: string;
  phoneNumber: string;
  gender: 'MALE' | 'FEMALE';
  email: string;
  password: string;
  passwordConfirmation: string;
};

export function toE164Phone(phone: string): string {
  const compact = phone.replace(/[^\d+]/g, '');
  if (compact.startsWith('+')) return compact;
  return `+${compact.replace(/^\+/, '')}`;
}

/** `DD/MM/AAAA` (the form mask) → `YYYY-MM-DD` (the API). */
export function toApiBirthDate(value: string): string {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) throw new Error('Informe a data de nascimento no formato DD/MM/AAAA');
  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
}

export function toApiGender(gender: Gender | '' | undefined): 'MALE' | 'FEMALE' {
  if (gender === 'feminino') return 'FEMALE';
  if (gender === 'masculino') return 'MALE';
  throw new Error('Selecione o gênero');
}

/**
 * Registers a supporter account. Confidential PII (`email`, `phoneNumber`,
 * `password`, `passwordConfirmation`) is sealed in the browser into
 * `encryptedEnvelope` so the Next.js BFF never sees plaintext PII (ADR-0045).
 */
export async function registerAccount(payload: SignupPayload): Promise<{ user: AuthUser }> {
  const { fullName, username, gender, email, phoneNumber, password, passwordConfirmation } =
    payload;
  return callAction(() =>
    callSealedAction({
      purpose: 'account.signup',
      publicFields: { fullName, username, gender },
      confidential: { email, phoneNumber, password, passwordConfirmation },
      action: registerAccountAction,
    })
  );
}

/**
 * Signs up a missionary in one request; confidential PII (`email`, `phoneNumber`,
 * `password`, `passwordConfirmation`, `birthDate`, `identityDocument`) is sealed
 * in the browser into `encryptedEnvelope` (ADR-0045).
 */
export async function registerMissionary(
  payload: MissionarySignupInput
): Promise<{ user: AuthUser }> {
  const {
    fullName,
    username,
    gender,
    email,
    phoneNumber,
    password,
    passwordConfirmation,
    birthDate,
    identityDocument,
    identityType,
    aboutMe,
    missionaryAgencyId,
    missionaryAgency,
    faithCommunityId,
    faithCommunity,
  } = payload;

  const publicFields = {
    fullName,
    username,
    gender,
    ...(identityType !== undefined ? { identityType } : {}),
    ...(aboutMe !== undefined ? { aboutMe } : {}),
    ...(missionaryAgencyId !== undefined ? { missionaryAgencyId } : {}),
    ...(missionaryAgency !== undefined ? { missionaryAgency } : {}),
    ...(faithCommunityId !== undefined ? { faithCommunityId } : {}),
    ...(faithCommunity !== undefined ? { faithCommunity } : {}),
  };

  const confidential = {
    email,
    phoneNumber,
    password,
    passwordConfirmation,
    birthDate,
    ...(identityDocument !== undefined ? { identityDocument } : {}),
  };

  const { user } = await callAction(() =>
    callSealedAction({
      purpose: 'account.missionary_signup',
      publicFields,
      confidential,
      action: registerMissionaryAction,
    })
  );
  return { user };
}
