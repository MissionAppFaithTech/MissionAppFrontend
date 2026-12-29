import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { withSignedSession } from '@/lib/server/signedRoute';
import type { BackendCursorMeta, BackendImpactProject } from '@/types/backend';

const createImpactProjectSchema = z.object({
  title: z.string().trim().min(1, 'Informe o título').max(255),
  description: z.string().trim().min(1, 'Informe a descrição').max(10000),
  coverImageAssetId: z.uuid(),
  videoUrl: z.string().trim().max(2048).optional(),
});

const LIST_PARAMS = ['search', 'missionaryId', 'cursor', 'limit'] as const;

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const name of LIST_PARAMS) {
    const value = incoming.get(name);
    if (value) query.set(name, value);
  }
  const suffix = query.size > 0 ? `?${query}` : '';

  return withSession(
    request,
    'api/impact-projects GET',
    'Não foi possível carregar os projetos de impacto',
    async (session) => {
      const result = await backendFetch<{
        data: { impactProjects: BackendImpactProject[] };
        meta: BackendCursorMeta;
      }>(`/viewer/impact-projects${suffix}`, { session });
      return NextResponse.json({ data: result.data.impactProjects, meta: result.meta });
    }
  );
}

const creation = {
  schema: createImpactProjectSchema,
  tag: 'api/impact-projects POST',
  fallback: 'Não foi possível criar o projeto de impacto',
  invalidMessage: 'Dados do projeto de impacto inválidos',
};

export function POST(request: Request) {
  return withSignedSession(request, creation, async ({ session, signed, input }) => {
    const { data } = await backendFetch<{ data: { impactProject: BackendImpactProject } }>(
      '/impact-projects',
      { method: 'POST', body: input, session, signed }
    );
    await expirePublicProfile(session);
    return NextResponse.json({ data }, { status: 201 });
  });
}
