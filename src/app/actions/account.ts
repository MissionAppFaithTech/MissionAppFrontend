'use server';

import { updateTag } from 'next/cache';
import { cookies, headers } from 'next/headers';
import type { AuthTokensResponse, AuthUser } from '@/lib/api/auth-response';
import { backendFetch } from '@/lib/api/backend';
import { catalogTag } from '@/lib/cache/tags';
import { browserHeaders } from '@/lib/auth/browserId';
import { expireAuthCookies, setAuthCookies } from '@/lib/auth/cookies';
import { deviceHeaders, deviceIdFor, rememberDeviceId } from '@/lib/auth/device';
import { actionFailure, parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { ownerUsername, showSavedProfile } from '@/lib/server/profileCache';
import { opaqueEnvelopeSchema } from '@/lib/server/sealedBff';
import {
  closeAccountEnvelopeInputSchema,
  missionarySignupInputSchema,
  signupInputSchema,
  updateAccountProfileInputSchema,
} from '@/schemas/actions.schema';
import type { BackendUser, MissionaryProfilePayload } from '@/types/backend';

/** Account mutations (ADR-0006 & Zero-Trust BFF ADR-0046). */

export type SealedSignupInput = {
  fullName: string;
  username: string;
  gender: 'MALE' | 'FEMALE';
  encryptedEnvelope: string;
};

type CatalogItemInput = {
  name: string;
  phoneNumber?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  website?: string;
};

export type MissionarySignupInput = {
  fullName: string;
  username: string;
  phoneNumber: string;
  gender: 'MALE' | 'FEMALE';
  email: string;
  password: string;
  passwordConfirmation: string;
  /** `YYYY-MM-DD`. */
  birthDate: string;
  identityType?: 'CPF' | 'PASSPORT';
  identityDocument?: string;
  aboutMe?: string;
  /** A catalog agency, or `missionaryAgency` to register a new one (exactly one). */
  missionaryAgencyId?: string;
  missionaryAgency?: CatalogItemInput;
  /** A catalog community, or `faithCommunity` to register a new one (at most one). */
  faithCommunityId?: string;
  faithCommunity?: CatalogItemInput & { pastorName?: string; pastorPhone?: string };
};

export type SealedMissionarySignupInput = SealedSignupInput & {
  identityType?: 'CPF' | 'PASSPORT';
  aboutMe?: string;
  missionaryAgencyId?: string;
  missionaryAgency?: CatalogItemInput;
  faithCommunityId?: string;
  faithCommunity?: CatalogItemInput & { pastorName?: string; pastorPhone?: string };
};

type SignupResponse<T> = { data: AuthTokensResponse['data'] & T };

/**
 * Posts a public sign-up and stores the session it returns in httpOnly cookies,
 * sending the device headers the backend keys the session on.
 */
async function signUp<T>(
  path: string,
  body: object,
  fallbackMessage: string,
  tag: string
): Promise<ActionResult<SignupResponse<T>['data']>> {
  try {
    const store = await cookies();
    const deviceId = deviceIdFor(store);
    const result = await backendFetch<SignupResponse<T>>(path, {
      method: 'POST',
      body,
      headers: { ...deviceHeaders(await headers(), deviceId), ...browserHeaders(store) },
    });
    setAuthCookies(store, {
      accessToken: result.data.accessToken,
      refreshToken: result.data.refreshToken,
    });
    rememberDeviceId(store, deviceId);
    return { ok: true, data: result.data };
  } catch (error) {
    return actionFailure(error, fallbackMessage, tag);
  }
}

export async function registerAccountAction(
  input: SealedSignupInput
): Promise<ActionResult<{ user: AuthUser }>> {
  const parsed = parseInput(signupInputSchema, input, 'Dados de cadastro inválidos');
  if (!parsed.ok) return parsed;

  const result = await signUp(
    '/accounts',
    parsed.data,
    'Não foi possível conectar ao servidor de cadastro',
    'actions/accounts'
  );
  return result.ok ? { ok: true, data: { user: result.data.user } } : result;
}

/**
 * Signs up a missionary in one request (`POST /accounts/missionaries`).
 * Confidential PII (`email`, `phoneNumber`, `password`, `birthDate`,
 * `identityDocument`) arrives sealed in `encryptedEnvelope` (ADR-0046).
 */
export async function registerMissionaryAction(
  input: SealedMissionarySignupInput
): Promise<ActionResult<{ user: AuthUser } & MissionaryProfilePayload>> {
  const parsed = parseInput(missionarySignupInputSchema, input, 'Dados de cadastro inválidos');
  if (!parsed.ok) return parsed;

  const result = await signUp<MissionaryProfilePayload>(
    '/accounts/missionaries',
    parsed.data,
    'Não foi possível conectar ao servidor de cadastro',
    'actions/accounts-missionaries'
  );
  if (!result.ok) return result;
  // A new agency or church registered with the account must show up in the
  // next catalog search (backend ADR-0041).
  if (parsed.data.missionaryAgency) updateTag(catalogTag('missionaryAgencies'));
  if (parsed.data.faithCommunity) updateTag(catalogTag('faithCommunities'));
  const { user, missionary, workAddress, missionaryAgency, faithCommunity } = result.data;
  return { ok: true, data: { user, missionary, workAddress, missionaryAgency, faithCommunity } };
}

/**
 * Updates the login email after verifying the current password (`PATCH /account/email`).
 * Aceita exclusivamente `{ encryptedEnvelope }` selado no browser (ADR-0046).
 */
export async function changeEmailAction(input: {
  encryptedEnvelope: string;
}): Promise<ActionResult<{ user: BackendUser }>> {
  const bodyResult = parseInput(opaqueEnvelopeSchema, input, 'Envelope de e-mail inválido');
  if (!bodyResult.ok) return bodyResult;

  const result = await runWithSession(
    'actions/change-email',
    'Não foi possível alterar o e-mail',
    async (accessToken) => {
      const saved = await backendFetch<{ data: { user: BackendUser } }>('/account/email', {
        method: 'PATCH',
        body: bodyResult.data,
        accessToken,
      });
      return saved.data;
    }
  );
  if (!result.ok) return result;

  showSavedProfile(result.data.user.username);
  return result;
}

const WRONG_CURRENT_PASSWORD = 'A senha atual está incorreta.';

/**
 * The backend answers a wrong current password with `E_INVALID_CREDENTIALS`,
 * whose copy speaks of "e-mail ou senha": point at the field the user typed.
 */
function withWrongCurrentPassword<T>(result: ActionResult<T>): ActionResult<T> {
  if (result.ok || result.code !== 'E_INVALID_CREDENTIALS') return result;
  return {
    ...result,
    message: WRONG_CURRENT_PASSWORD,
    fieldErrors: { ...result.fieldErrors, currentPassword: WRONG_CURRENT_PASSWORD },
  };
}

/**
 * Changes the password (`PATCH /account/password`, RF 15.2.2).
 * Credenciais trafegam exclusivamente dentro de `encryptedEnvelope` (ADR-0046).
 */
export async function changePasswordAction(input: {
  encryptedEnvelope: string;
}): Promise<ActionResult<{ reauthenticationRequired: true }>> {
  const parsed = parseInput(opaqueEnvelopeSchema, input, 'Dados de senha inválidos');
  if (!parsed.ok) return parsed;

  const store = await cookies();
  const result = await runWithSession(
    'actions/change-password',
    'Não foi possível alterar a senha',
    async (accessToken) => {
      await backendFetch('/account/password', {
        method: 'PATCH',
        body: parsed.data,
        accessToken,
      });
      expireAuthCookies(store);
      return { reauthenticationRequired: true as const };
    }
  );
  return withWrongCurrentPassword(result);
}

export type AccountClosure = 'DEACTIVATED' | 'DELETED';

/**
 * Closes the account (`DELETE /account`, RF 15.5): `currentPassword` trafega
 * exclusivamente dentro de `encryptedEnvelope` (ADR-0046).
 */
export async function closeAccountAction(input: {
  role: 'missionary' | 'supporter';
  confirmation?: string;
  encryptedEnvelope: string;
}): Promise<ActionResult<{ closure: AccountClosure }>> {
  const parsed = parseInput(
    closeAccountEnvelopeInputSchema,
    input,
    'Confirme o encerramento da conta'
  );
  if (!parsed.ok) return parsed;

  const store = await cookies();
  const result = await runWithSession(
    'actions/close-account',
    'Não foi possível encerrar a conta',
    async (accessToken) => {
      // Read before closing: afterwards the account no longer answers.
      const username = await ownerUsername(accessToken);
      const closed = await backendFetch<{ data: { closure: AccountClosure } }>('/account', {
        method: 'DELETE',
        body: { encryptedEnvelope: parsed.data.encryptedEnvelope },
        accessToken,
      });
      expireAuthCookies(store);
      return { closure: closed.data.closure, username };
    }
  );
  if (!result.ok) return withWrongCurrentPassword(result);

  showSavedProfile(result.data.username);
  return { ok: true, data: { closure: result.data.closure } };
}

/**
 * Saves the header fields. Expires the public profile cache under the old and
 * the new username (ADR-0004) and re-renders the page with the saved data.
 */
export async function updateAccountProfileAction(input: {
  fullName?: string;
  username?: string;
  biography?: string | null;
  profilePictureId?: string | null;
  faithCommunityId?: string | null;
}): Promise<ActionResult<{ user: BackendUser }>> {
  const parsed = parseInput(updateAccountProfileInputSchema, input, 'Dados de perfil inválidos');
  if (!parsed.ok) return parsed;

  const result = await runWithSession(
    'actions/account-profile',
    'Não foi possível salvar o perfil',
    async (accessToken) => {
      // A new username moves the public page: the old one must stop being served.
      const previous = parsed.data.username ? await ownerUsername(accessToken) : undefined;
      const saved = await backendFetch<{ data: { user: BackendUser } }>('/account/profile', {
        method: 'PATCH',
        body: parsed.data,
        accessToken,
      });
      return { user: saved.data.user, previous };
    }
  );
  if (!result.ok) return result;

  const { user, previous } = result.data;
  showSavedProfile(previous, user.username);
  return { ok: true, data: { user } };
}
