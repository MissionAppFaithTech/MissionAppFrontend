'use server';

import { updateTag } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import type { AuthTokensResponse, AuthUser } from '@/lib/api/auth-response';
import { backendFetch } from '@/lib/api/backend';
import { catalogTag } from '@/lib/cache/tags';
import { expireAuthCookies, setAuthCookies } from '@/lib/auth/cookies';
import { deviceHeaders, deviceIdFor, rememberDeviceId } from '@/lib/auth/device';
import { actionFailure, parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { ownerUsername, showSavedProfile } from '@/lib/server/profileCache';
import {
  accountClosureSchema,
  emailChangeSchema,
  passwordChangeSchema,
} from '@/schemas/accountSettings.schema';
import {
  missionarySignupInputSchema,
  signupInputSchema,
  updateAccountProfileInputSchema,
} from '@/schemas/actions.schema';
import type { BackendUser, MissionaryProfilePayload } from '@/types/backend';

/** Account mutations (ADR-0006). Inputs are untrusted: always validated here. */

type SignupInput = {
  fullName: string;
  username: string;
  phoneNumber: string;
  gender: 'MALE' | 'FEMALE';
  email: string;
  password: string;
  passwordConfirmation: string;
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

export type MissionarySignupInput = SignupInput & {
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
      headers: deviceHeaders(await headers(), deviceId),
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

const PASSWORD_MISMATCH = { ok: false, status: 422, message: 'As senhas não coincidem' } as const;

export async function registerAccountAction(
  input: SignupInput
): Promise<ActionResult<{ user: AuthUser }>> {
  const parsed = parseInput(signupInputSchema, input, 'Dados de cadastro inválidos');
  if (!parsed.ok) return parsed;
  if (parsed.data.password !== parsed.data.passwordConfirmation) return PASSWORD_MISMATCH;

  const result = await signUp(
    '/accounts',
    parsed.data,
    'Não foi possível conectar ao servidor de cadastro',
    'actions/accounts'
  );
  return result.ok ? { ok: true, data: { user: result.data.user } } : result;
}

/**
 * Signs up a missionary in one request (`POST /accounts/missionaries`). The
 * session it returns already has the MISSIONARY role: no second login.
 */
export async function registerMissionaryAction(
  input: MissionarySignupInput
): Promise<ActionResult<{ user: AuthUser } & MissionaryProfilePayload>> {
  const parsed = parseInput(missionarySignupInputSchema, input, 'Dados de cadastro inválidos');
  if (!parsed.ok) return parsed;
  if (parsed.data.password !== parsed.data.passwordConfirmation) return PASSWORD_MISMATCH;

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

const opaqueEnvelopeSchema = z.strictObject({
  encryptedEnvelope: z.string().min(20, 'Envelope criptografado inválido.'),
});

/**
 * Updates the login email after verifying the current password (`PATCH /account/email`).
 * Aceita também `{ encryptedEnvelope }` selado no browser (ADR-0045), para que
 * o BFF trafegue apenas JWE opaco sem ver o e-mail nem a senha em texto plano.
 */
export async function changeEmailAction(
  input: { email: string; currentPassword: string } | { encryptedEnvelope: string }
): Promise<ActionResult<{ user: BackendUser }>> {
  const isEnvelope = typeof input === 'object' && input !== null && 'encryptedEnvelope' in input;

  const bodyResult = isEnvelope
    ? parseInput(opaqueEnvelopeSchema, input, 'Envelope de e-mail inválido')
    : parseInput(emailChangeSchema(undefined), input, 'Dados de e-mail inválidos');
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
 * Changes the password (`PATCH /account/password`, RF 15.2.2). The backend
 * revokes every session afterwards, so the auth cookies are cleared.
 */
export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  newPasswordConfirmation: string;
}): Promise<ActionResult<{ reauthenticationRequired: true }>> {
  const parsed = parseInput(passwordChangeSchema, input, 'Dados de senha inválidos');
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
 * Closes the account (`DELETE /account`, RF 15.5): the backend deactivates a
 * missionary (soft delete) or deletes a supporter (hard delete) and ends every
 * session. The public profile cache is expired so the page stops being served.
 */
export async function closeAccountAction(input: {
  role: 'missionary' | 'supporter';
  currentPassword: string;
  confirmation?: string;
}): Promise<ActionResult<{ closure: AccountClosure }>> {
  const role = input?.role === 'supporter' ? 'supporter' : 'missionary';
  const parsed = parseInput(accountClosureSchema(role), input, 'Confirme o encerramento da conta');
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
        body: { currentPassword: parsed.data.currentPassword },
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
