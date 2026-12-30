import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { createdItemFrom } from '@/lib/api/catalog';
import { expireCatalog } from '@/lib/server/profileCache';
import { withSignedSession } from '@/lib/server/signedRoute';
import { catalogSearchRoute } from '@/lib/server/catalogSearchRoute';
import { createCatalogItemInputSchema } from '@/schemas/actions.schema';

/** Public search (backend ADR-0041): no session needed, so sign-up can use it. */
export const GET = catalogSearchRoute(
  'faithCommunities',
  'Não foi possível buscar as comunidades de fé'
);

const creation = {
  schema: createCatalogItemInputSchema,
  tag: 'api/faith-communities POST',
  fallback: 'Não foi possível cadastrar a igreja',
  invalidMessage: 'Dados da igreja inválidos',
};

/** Registers a church that the search did not have. Only the browser of the session can (ADR-0012). */
export function POST(request: Request) {
  return withSignedSession(request, creation, async ({ session, signed, input }) => {
    const result = await backendFetch('/faith-communities', {
      method: 'POST',
      body: input,
      session,
      signed,
    });
    const item = createdItemFrom(result, 'faithCommunity');
    expireCatalog('faithCommunities');
    return NextResponse.json({ data: item });
  });
}
