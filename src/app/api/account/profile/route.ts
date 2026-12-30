import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { expireProfileOf, ownerUsername } from '@/lib/server/profileCache';
import { withSignedSession } from '@/lib/server/signedRoute';
import { updateAccountProfileInputSchema } from '@/schemas/actions.schema';
import type { BackendUser } from '@/types/backend';

const route = {
  schema: updateAccountProfileInputSchema,
  tag: 'api/account/profile',
  fallback: 'Não foi possível salvar o perfil',
  invalidMessage: 'Dados de perfil inválidos',
};

/** Saves the header of the profile: name, username, short biography, photo and church. */
export function PATCH(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    // A new username moves the public page: the old one must stop being served.
    const previous = input.username ? await ownerUsername(session) : undefined;
    const { data } = await backendFetch<{ data: { user: BackendUser } }>('/account/profile', {
      method: 'PATCH',
      body: input,
      session,
      signed,
    });
    for (const username of new Set([previous, data.user.username])) expireProfileOf(username);
    return NextResponse.json({ data: { user: data.user } });
  });
}
