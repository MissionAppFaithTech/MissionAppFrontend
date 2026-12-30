import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { createdItemFrom } from '@/lib/api/catalog';
import { expireCatalog } from '@/lib/server/profileCache';
import { withSignedSession } from '@/lib/server/signedRoute';
import { catalogSearchRoute } from '@/lib/server/catalogSearchRoute';
import { createMissionaryAgencyInputSchema } from '@/schemas/actions.schema';

/** Public search (backend ADR-0041): no session needed, so sign-up can use it. */
export const GET = catalogSearchRoute(
  'missionaryAgencies',
  'Não foi possível buscar as agências missionárias'
);

const creation = {
  schema: createMissionaryAgencyInputSchema,
  tag: 'api/missionary-agencies POST',
  fallback: 'Não foi possível cadastrar a agência missionária',
  invalidMessage: 'Dados da agência inválidos',
};

/** Registers an agency that the search did not have. Only the browser of the session can (ADR-0012). */
export function POST(request: Request) {
  return withSignedSession(request, creation, async ({ session, signed, input }) => {
    const result = await backendFetch('/missionary-agencies', {
      method: 'POST',
      body: input,
      session,
      signed,
    });
    const item = createdItemFrom(result, 'missionaryAgency');
    expireCatalog('missionaryAgencies');
    return NextResponse.json({ data: item });
  });
}
