import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { nothing, routeId, withSignedSession } from '@/lib/server/signedRoute';
import type { BackendMediaAsset } from '@/types/backend';

type RouteContext = { params: Promise<{ id: string }> };

const route = {
  schema: nothing,
  tag: 'api/media-assets/completion',
  fallback: 'Não foi possível confirmar o envio da imagem',
};

/** Confirms the direct-to-storage upload so the backend validates and compresses it. */
export function POST(request: Request, context: RouteContext) {
  return withSignedSession(request, route, async ({ session, signed }) => {
    const id = await routeId(context, 'Arquivo inválido');
    const { data } = await backendFetch<{ data: { mediaAsset: BackendMediaAsset } }>(
      `/media-assets/${id}/completion`,
      { method: 'POST', session, signed }
    );
    return NextResponse.json({ data }, { status: 202 });
  });
}
