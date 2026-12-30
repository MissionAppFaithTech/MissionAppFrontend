import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';
import {
  pendingMissionariesQuerySchema,
  pendingMissionariesResponseSchema,
} from '@/schemas/admin.schema';

const PAGE_SIZE = '20';

/** Missionaries waiting for approval. The API decides whether the person may see them. */
export async function GET(request: Request) {
  const query = pendingMissionariesQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams)
  );
  if (!query.success) return NextResponse.json({ message: 'Filtros inválidos' }, { status: 422 });

  const params = new URLSearchParams({ status: 'pending', limit: PAGE_SIZE });
  if (query.data.cursor) params.set('cursor', query.data.cursor);
  return withSession(
    request,
    'api/admin/missionaries GET',
    'Não foi possível carregar os cadastros',
    async (session) =>
      NextResponse.json(
        pendingMissionariesResponseSchema.parse(
          await backendFetch(`/admin/missionaries?${params}`, { session })
        )
      )
  );
}
