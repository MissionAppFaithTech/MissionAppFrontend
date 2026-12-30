import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { opaqueEnvelopeSchema } from '@/lib/server/sealedBff';
import { atCurrentPassword, routeId, withSignedSession } from '@/lib/server/signedRoute';

const route = {
  schema: opaqueEnvelopeSchema,
  tag: 'api/admin/missionaries/[id]/approval',
  fallback: 'Não foi possível aprovar o cadastro',
  invalidMessage: 'Confirme a aprovação com a sua senha',
};

/**
 * Approves one missionary. The administrator's password and the registration it is for are
 * sealed in the browser: this server cannot read them, and the API compares both.
 */
export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    const id = await routeId(context, 'Cadastro inválido');
    await backendFetch(`/admin/missionaries/${id}/approve`, {
      method: 'POST',
      body: input,
      session,
      signed,
    }).catch(atCurrentPassword);
    return NextResponse.json({ data: { id } });
  });
}
