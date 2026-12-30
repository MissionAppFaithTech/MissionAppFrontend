import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';
import { expirePublicProfile } from '@/lib/server/profileCache';
import { nothing, routeId, withSignedSession } from '@/lib/server/signedRoute';
import { postIdSchema, postResponseSchema, updatePostSchema } from '@/schemas/post.schema';

type RouteContext = { params: Promise<{ id: string }> };

const INVALID_ID = 'Postagem inválida';

export async function GET(request: Request, context: RouteContext) {
  const parsed = postIdSchema.safeParse((await context.params).id);
  if (!parsed.success) return NextResponse.json({ message: INVALID_ID }, { status: 422 });
  return withSession(
    request,
    'api/posts/id GET',
    'Não foi possível carregar a postagem',
    async (session) => {
      return NextResponse.json(
        postResponseSchema.parse(await backendFetch(`/viewer/posts/${parsed.data}`, { session }))
      );
    }
  );
}

const edition = {
  schema: updatePostSchema,
  tag: 'api/posts/id PATCH',
  fallback: 'Não foi possível salvar a postagem',
  invalidMessage: 'Revise os campos da postagem',
};
const removal = {
  schema: nothing,
  tag: 'api/posts/id DELETE',
  fallback: 'Não foi possível excluir a postagem',
};

export function PATCH(request: Request, context: RouteContext) {
  return withSignedSession(request, edition, async ({ session, signed, input }) => {
    const id = await routeId(context, INVALID_ID);
    const call = { method: 'PATCH', body: input, session, signed };
    const { post } = postResponseSchema.parse(await backendFetch(`/posts/${id}`, call)).data;
    await expirePublicProfile(session);
    return NextResponse.json({ data: post });
  });
}

export function DELETE(request: Request, context: RouteContext) {
  return withSignedSession(request, removal, async ({ session, signed }) => {
    const id = await routeId(context, INVALID_ID);
    await backendFetch(`/posts/${id}`, { method: 'DELETE', session, signed });
    await expirePublicProfile(session);
    return NextResponse.json({ data: { id } });
  });
}
