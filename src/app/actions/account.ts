'use server';

import { updateTag } from 'next/cache';
import { cookies } from 'next/headers';
import { backendFetch } from '@/lib/api/backend';
import { catalogTag } from '@/lib/cache/tags';
import { browserHeaders } from '@/lib/auth/browserId';
import { actionFailure, parseInput, type ActionResult } from '@/lib/server/action';
import { missionarySignupInputSchema } from '@/schemas/actions.schema';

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
