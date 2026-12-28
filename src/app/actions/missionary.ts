'use server';

import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import type { SealedSession } from '@/lib/session/sealedSession';
import { parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { ownerUsername, showSavedProfile } from '@/lib/server/profileCache';
import { updateAboutInputSchema, updatePublicContactsInputSchema } from '@/schemas/actions.schema';
import type {
  BackendMissionary,
  BackendWorkAddress,
  MissionaryProfilePayload,
} from '@/types/backend';

/** Missionary profile mutations (ADR-0006). Inputs are untrusted: always validated here. */

async function savePublicProfileData<T>(
  contextId: string | null,
  tag: string,
  fallbackMessage: string,
  save: (session: SealedSession) => Promise<T>
): Promise<ActionResult<T>> {
  const result = await runWithSession(contextId, tag, fallbackMessage, async (session) => ({
    value: await save(session),
    username: await ownerUsername(session),
  }));
  if (!result.ok) return result;

  showSavedProfile(result.data.username);
  return { ok: true, data: result.data.value };
}

export async function updatePublicContactsAction(
  contextId: string | null,
  input: {
    publicEmail?: string | null;
    publicPhone?: string | null;
    publicPhoneIsWhatsapp?: boolean;
    donationMessage?: string | null;
  }
): Promise<ActionResult<{ missionary: BackendMissionary }>> {
  const parsed = parseInput(updatePublicContactsInputSchema, input, 'Contatos públicos inválidos');
  if (!parsed.ok) return parsed;

  return savePublicProfileData(
    contextId,
    'actions/public-contacts',
    'Não foi possível salvar os contatos públicos',
    async (session) => {
      const result = await backendFetch<{ data: { missionary: BackendMissionary } }>(
        '/missionaries/profile',
        { method: 'PATCH', body: parsed.data, session }
      );
      return result.data;
    }
  );
}

export async function updateAboutAction(
  contextId: string | null,
  input: {
    aboutMe?: string | null;
    missionStorySummary?: string | null;
    originLocation?: string | null;
    prayerRequest?: string | null;
    lifeVerse?: string | null;
    faithCommunityId?: string | null;
    missionaryAgencyId?: string;
    workAddress?: { city: string; state: string; country: string };
    encryptedEnvelope?: string;
  }
): Promise<ActionResult<MissionaryProfilePayload>> {
  const parsed = parseInput(updateAboutInputSchema, input, 'Dados do Sobre inválidos');
  if (!parsed.ok) return parsed;

  return savePublicProfileData(
    contextId,
    'actions/about',
    'Não foi possível salvar o Sobre',
    async (session) => {
      // One request saves the texts, the catalog links and the work address.
      const result = await backendFetch<{ data: MissionaryProfilePayload }>('/missionaries/about', {
        method: 'PATCH',
        body: parsed.data,
        session,
      });
      return result.data;
    }
  );
}

const updateWorkAddressEnvelopeSchema = z.strictObject({
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
  encryptedEnvelope: z.string().min(20),
});

/**
 * Atualiza endereço de atuação com `zip` e `district` selados no browser via
 * JWE (`encryptedEnvelope`), impedindo que o BFF veja a localização exata (ADR-0046).
 */
export async function updateWorkAddressAction(
  contextId: string | null,
  input: {
    city: string;
    state: string;
    country: string;
    encryptedEnvelope: string;
  }
): Promise<ActionResult<{ workAddress: BackendWorkAddress }>> {
  const parsed = parseInput(
    updateWorkAddressEnvelopeSchema,
    input,
    'Dados de endereço de atuação inválidos'
  );
  if (!parsed.ok) return parsed;

  return savePublicProfileData(
    contextId,
    'actions/work-address',
    'Não foi possível salvar o local de atuação',
    async (session) => {
      const result = await backendFetch<{ data: { workAddress: BackendWorkAddress } }>(
        '/missionaries/work-address',
        { method: 'PATCH', body: parsed.data, session }
      );
      return result.data;
    }
  );
}
