import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { bffErrorResponse, withSession } from '@/lib/api/bff';
import { AUTH_COOKIE } from '@/lib/auth/cookies';
import { postListSchema, postsResponseSchema } from '@/schemas/post.schema';

const FALLBACK = 'Não foi possível carregar as postagens';

/**
 * Posts for client islands. A member reads with their session (with `isLiked`);
 * a visitor, without any auth cookie, reads the public posts anonymously
 * (RF 1.4): the backend shows them only what is public.
 */
export async function GET(request: Request) {
  const parsed = postListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success)
    return NextResponse.json({ message: 'Filtros de postagens inválidos' }, { status: 422 });
  // Every key in `parsed.data` came from the query string (or is the `limit` default),
  // so no value is ever undefined here.
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(parsed.data)) params.set(key, String(value));
  const read = async (accessToken?: string) =>
    NextResponse.json(
      postsResponseSchema.parse(await backendFetch(`/posts?${params}`, { accessToken }))
    );

  const store = await cookies();
  const hasSession = Boolean(
    store.get(AUTH_COOKIE.accessToken) ?? store.get(AUTH_COOKIE.refreshToken)
  );
  if (!hasSession) {
    try {
      return await read();
    } catch (error) {
      return bffErrorResponse(error, FALLBACK, 'api/posts GET (public)');
    }
  }
  return withSession('api/posts GET', FALLBACK, read);
}
