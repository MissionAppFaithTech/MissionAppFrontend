import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';
import { followResponseSchema, userIdSchema } from '@/schemas/follow.schema';

/** Whether the logged-in viewer follows this missionary (RF 10.3). */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const parsed = userIdSchema.safeParse((await context.params).id);
  if (!parsed.success) return NextResponse.json({ message: 'Usuário inválido' }, { status: 422 });
  return withSession(
    'api/users/id/follow GET',
    'Não foi possível carregar se você segue este perfil',
    async (accessToken) =>
      NextResponse.json(
        followResponseSchema.parse(
          await backendFetch(`/users/${parsed.data}/follow`, { accessToken })
        )
      )
  );
}
