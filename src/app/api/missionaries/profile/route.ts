import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { withSignedSession } from '@/lib/server/signedRoute';
import { updatePublicContactsInputSchema } from '@/schemas/actions.schema';
import type { BackendMissionary } from '@/types/backend';

const route = {
  schema: updatePublicContactsInputSchema,
  tag: 'api/missionaries/profile',
  fallback: 'Não foi possível salvar os contatos públicos',
  invalidMessage: 'Contatos públicos inválidos',
};

/** Saves the contacts shown on the public profile. */
export function PATCH(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    const { data } = await backendFetch<{ data: { missionary: BackendMissionary } }>(
      '/missionaries/profile',
      { method: 'PATCH', body: input, session, signed }
    );
    await expirePublicProfile(session);
    return NextResponse.json({ data });
  });
}
