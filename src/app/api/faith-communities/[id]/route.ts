import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';
import { createdItemFrom } from '@/lib/api/catalog';
import { expireCatalog, expirePublicProfile } from '@/lib/server/profileCache';
import { routeId, withSignedSession } from '@/lib/server/signedRoute';
import { faithCommunityIdSchema, updateFaithCommunityInputSchema } from '@/schemas/actions.schema';
import type { BackendFaithCommunity } from '@/types/backend';

type RouteContext = { params: Promise<{ id: string }> };

const INVALID_ID = 'Comunidade de fé inválida';

export async function GET(request: Request, context: RouteContext) {
  const parsed = faithCommunityIdSchema.safeParse((await context.params).id);
  if (!parsed.success) {
    return NextResponse.json({ message: INVALID_ID }, { status: 422 });
  }
  return withSession(
    request,
    'api/faith-communities/id GET',
    'Não foi possível carregar os dados da comunidade de fé',
    async (session) => {
      const result = await backendFetch<{ data: { faithCommunity: BackendFaithCommunity } }>(
        `/faith-communities/${encodeURIComponent(parsed.data)}`,
        { session }
      );
      return NextResponse.json(result);
    }
  );
}

const edition = {
  schema: updateFaithCommunityInputSchema,
  tag: 'api/faith-communities/id PATCH',
  fallback: 'Não foi possível atualizar a igreja',
  invalidMessage: 'Dados da igreja inválidos',
};

export function PATCH(request: Request, context: RouteContext) {
  return withSignedSession(request, edition, async ({ session, signed, input }) => {
    const id = await routeId(context, INVALID_ID);
    const call = { method: 'PATCH', body: input, session, signed };
    const item = createdItemFrom(
      await backendFetch(`/faith-communities/${id}`, call),
      'faithCommunity'
    );
    expireCatalog('faithCommunities');
    await expirePublicProfile(session);
    return NextResponse.json({ data: item });
  });
}
