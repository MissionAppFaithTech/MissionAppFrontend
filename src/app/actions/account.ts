'use server';

import { updateTag } from 'next/cache';
import { cookies } from 'next/headers';
import type { AuthUser } from '@/lib/api/auth-response';
import { backendFetch } from '@/lib/api/backend';
import { catalogTag } from '@/lib/cache/tags';
import { browserHeaders } from '@/lib/auth/browserId';
import { actionFailure, parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { ownerUsername, showSavedProfile } from '@/lib/server/profileCache';
import { opaqueEnvelopeSchema } from '@/lib/server/sealedBff';
import { forgetSession, openSessionWith } from '@/lib/server/sessionTokens';
import {
  closeAccountEnvelopeInputSchema,
  missionarySignupInputSchema,
  signupInputSchema,
  updateAccountProfileInputSchema,
} from '@/schemas/actions.schema';
import type { BackendUser } from '@/types/backend';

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

const SIGNUP_FALLBACK = 'Não foi possível conectar ao servidor de cadastro';

/**
 * Creates a supporter, who is signed in right away: the account and its first session
 * are created together.
 */
export async function registerAccountAction(
  input: SealedSignupInput
): Promise<ActionResult<{ user: AuthUser }>> {
  const parsed = parseInput(signupInputSchema, input, 'Dados de cadastro inválidos');
  if (!parsed.ok) return parsed;

  try {
    const { user } = await openSessionWith<{ user: AuthUser }>(
      '/accounts',
      parsed.data,
      browserHeaders(await cookies())
    );
    return { ok: true, data: { user } };
  } catch (error) {
    return actionFailure(error, SIGNUP_FALLBACK, 'actions/accounts');
  }
}

/**
 * Signs up a missionary in one request (`POST /accounts/missionaries`).
 * Confidential PII (`email`, `phoneNumber`, `password`, `birthDate`,
 * `identityDocument`) arrives sealed in `encryptedEnvelope` (ADR-0046).
 *
 * The account waits for the team's approval, so there is no session to store
 * (backend ADR-0048).
 */
export async function registerMissionaryAction(
  input: SealedMissionarySignupInput
): Promise<ActionResult<{ next: 'await_approval' }>> {
  const parsed = parseInput(missionarySignupInputSchema, input, 'Dados de cadastro inválidos');
  if (!parsed.ok) return parsed;

  try {
    await backendFetch('/accounts/missionaries', {
      method: 'POST',
      body: parsed.data,
      headers: browserHeaders(await cookies()),
    });
  } catch (error) {
    return actionFailure(error, SIGNUP_FALLBACK, 'actions/accounts-missionaries');
  }
  // A new agency or church registered with the account must show up in the
  // next catalog search (backend ADR-0041).
  if (parsed.data.missionaryAgency) updateTag(catalogTag('missionaryAgencies'));
  if (parsed.data.faithCommunity) updateTag(catalogTag('faithCommunities'));
  return { ok: true, data: { next: 'await_approval' } };
}

/**
 * Updates the login email after verifying the current password (`PATCH /account/email`).
 * Aceita exclusivamente `{ encryptedEnvelope }` selado no browser (ADR-0046).
 * The API ends every session, this one included, so the cookies go too.
 */
export async function changeEmailAction(
  contextId: string | null,
  input: {
    encryptedEnvelope: string;
  }
): Promise<ActionResult<{ reauthenticationRequired: true }>> {
  const parsed = parseInput(opaqueEnvelopeSchema, input, 'Envelope de e-mail inválido');
  if (!parsed.ok) return parsed;

  return runWithSession(
    contextId,
    'actions/change-email',
    'Não foi possível alterar o e-mail',
    async (session) => {
      await backendFetch('/account/email', { method: 'PATCH', body: parsed.data, session });
      await forgetSession(session.contextId);
      return { reauthenticationRequired: true as const };
    }
  );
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
export async function changePasswordAction(
  contextId: string | null,
  input: {
    encryptedEnvelope: string;
  }
): Promise<ActionResult<{ reauthenticationRequired: true }>> {
  const parsed = parseInput(opaqueEnvelopeSchema, input, 'Dados de senha inválidos');
  if (!parsed.ok) return parsed;

  const result = await runWithSession(
    contextId,
    'actions/change-password',
    'Não foi possível alterar a senha',
    async (session) => {
      await backendFetch('/account/password', {
        method: 'PATCH',
        body: parsed.data,
        session,
      });
      await forgetSession(session.contextId);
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
export async function closeAccountAction(
  contextId: string | null,
  input: {
    role: 'missionary' | 'supporter';
    confirmation?: string;
    encryptedEnvelope: string;
  }
): Promise<ActionResult<{ closure: AccountClosure }>> {
  const parsed = parseInput(
    closeAccountEnvelopeInputSchema,
    input,
    'Confirme o encerramento da conta'
  );
  if (!parsed.ok) return parsed;

  const result = await runWithSession(
    contextId,
    'actions/close-account',
    'Não foi possível encerrar a conta',
    async (session) => {
      // Read before closing: afterwards the account no longer answers.
      const username = await ownerUsername(session);
      const closed = await backendFetch<{ data: { closure: AccountClosure } }>('/account', {
        method: 'DELETE',
        body: { encryptedEnvelope: parsed.data.encryptedEnvelope },
        session,
      });
      await forgetSession(session.contextId);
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
export async function updateAccountProfileAction(
  contextId: string | null,
  input: {
    fullName?: string;
    username?: string;
    biography?: string | null;
    profilePictureId?: string | null;
    faithCommunityId?: string | null;
  }
): Promise<ActionResult<{ user: BackendUser }>> {
  const parsed = parseInput(updateAccountProfileInputSchema, input, 'Dados de perfil inválidos');
  if (!parsed.ok) return parsed;

  const result = await runWithSession(
    contextId,
    'actions/account-profile',
    'Não foi possível salvar o perfil',
    async (session) => {
      // A new username moves the public page: the old one must stop being served.
      const previous = parsed.data.username ? await ownerUsername(session) : undefined;
      const saved = await backendFetch<{ data: { user: BackendUser } }>('/account/profile', {
        method: 'PATCH',
        body: parsed.data,
        session,
      });
      return { user: saved.data.user, previous };
    }
  );
  if (!result.ok) return result;

  const { user, previous } = result.data;
  showSavedProfile(previous, user.username);
  return { ok: true, data: { user } };
}
