import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { bffErrorResponse, withSession } from '@/lib/api/bff';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { CONTEXT_HEADER } from '@/lib/server/requestSession';
import { withSignedSession } from '@/lib/server/signedRoute';
import {
  createPostSchema,
  postListSchema,
  postResponseSchema,
  postsResponseSchema,
} from '@/schemas/post.schema';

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

const creation = {
  schema: createPostSchema,
  tag: 'api/posts POST',
  fallback: 'Não foi possível publicar',
  invalidMessage: 'Revise os campos da postagem',
};

/** Publishes a post. Only the browser of the session can (ADR-0012). */
export function POST(request: Request) {
  return withSignedSession(request, creation, async ({ session, signed, input }) => {
    const result = await backendFetch('/posts', { method: 'POST', body: input, session, signed });
    const { post } = postResponseSchema.parse(result).data;
    await expirePublicProfile(session);
    return NextResponse.json({ data: post });
  });
}
