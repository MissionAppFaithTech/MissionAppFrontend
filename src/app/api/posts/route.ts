import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { bffErrorResponse, withSession } from '@/lib/api/bff';
import { CONTEXT_HEADER } from '@/lib/server/requestSession';
import { postListSchema, postsResponseSchema } from '@/schemas/post.schema';

const FALLBACK = 'Não foi possível carregar as postagens';

/**
 * Posts for client islands. A member's page reads with its session (with `isLiked`); a
 * visitor's page, which sends no context, reads the public posts (RF 1.4).
 */
export async function GET(request: Request) {
  const parsed = postListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success)
    return NextResponse.json({ message: 'Filtros de postagens inválidos' }, { status: 422 });
  // Every key in `parsed.data` came from the query string (or is the `limit` default),
  // so no value is ever undefined here.
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(parsed.data)) params.set(key, String(value));
  if (!request.headers.has(CONTEXT_HEADER)) {
    try {
      return NextResponse.json(postsResponseSchema.parse(await backendFetch(`/posts?${params}`)));
    } catch (error) {
      return bffErrorResponse(error, FALLBACK, 'api/posts GET (public)');
    }
  }
  return withSession(request, 'api/posts GET', FALLBACK, async (session) =>
    NextResponse.json(
      postsResponseSchema.parse(await backendFetch(`/viewer/posts?${params}`, { session }))
    )
  );
}
