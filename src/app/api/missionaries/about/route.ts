import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { withSignedSession } from '@/lib/server/signedRoute';
import { updateAboutInputSchema } from '@/schemas/actions.schema';
import type { MissionaryProfilePayload } from '@/types/backend';

const route = {
  schema: updateAboutInputSchema,
  tag: 'api/missionaries/about',
  fallback: 'Não foi possível salvar o Sobre',
  invalidMessage: 'Dados do Sobre inválidos',
};

/** One request saves the texts, the agency, the church and where the missionary works. */
export function PATCH(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    const { data } = await backendFetch<{ data: MissionaryProfilePayload }>('/missionaries/about', {
      method: 'PATCH',
      body: input,
      session,
      signed,
    });
    await expirePublicProfile(session);
    return NextResponse.json({ data });
  });
}
