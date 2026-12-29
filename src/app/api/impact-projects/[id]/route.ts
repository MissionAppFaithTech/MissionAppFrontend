import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { nothing, routeId, withSignedSession } from '@/lib/server/signedRoute';
import type { BackendImpactProject } from '@/types/backend';

type RouteContext = { params: Promise<{ id: string }> };

/** Every field is optional; `videoUrl: null` removes the video. */
const updateImpactProjectSchema = z.object({
  title: z.string().trim().min(1, 'Informe o título').max(255).optional(),
  description: z.string().trim().min(1, 'Informe a descrição').max(10000).optional(),
  coverImageAssetId: z.uuid().optional(),
  videoUrl: z.string().trim().max(2048).nullable().optional(),
});

const INVALID_ID = 'Projeto inválido';

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ message: INVALID_ID }, { status: 422 });
  }

  return withSession(
    request,
    'api/impact-projects/[id] GET',
    'Não foi possível carregar o projeto de impacto',
    async (session) => {
      const result = await backendFetch<{ data: { impactProject: BackendImpactProject } }>(
        `/viewer/impact-projects/${id}`,
        { session }
      );
      return NextResponse.json({ data: result.data });
    }
  );
}

const edition = {
  schema: updateImpactProjectSchema,
  tag: 'api/impact-projects/[id] PATCH',
  fallback: 'Não foi possível salvar o projeto de impacto',
  invalidMessage: 'Dados do projeto de impacto inválidos',
};
const removal = {
  schema: nothing,
  tag: 'api/impact-projects/[id] DELETE',
  fallback: 'Não foi possível excluir o projeto de impacto',
};

export function PATCH(request: Request, context: RouteContext) {
  return withSignedSession(request, edition, async ({ session, signed, input }) => {
    const id = await routeId(context, INVALID_ID);
    const { data } = await backendFetch<{ data: { impactProject: BackendImpactProject } }>(
      `/impact-projects/${id}`,
      { method: 'PATCH', body: input, session, signed }
    );
    await expirePublicProfile(session);
    return NextResponse.json({ data });
  });
}

export function DELETE(request: Request, context: RouteContext) {
  return withSignedSession(request, removal, async ({ session, signed }) => {
    const id = await routeId(context, INVALID_ID);
    await backendFetch(`/impact-projects/${id}`, { method: 'DELETE', session, signed });
    await expirePublicProfile(session);
    return NextResponse.json({ data: { id } });
  });
}
