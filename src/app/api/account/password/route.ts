import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { opaqueEnvelopeSchema } from '@/lib/server/sealedBff';
import { forgetSession } from '@/lib/server/sessionTokens';
import { atCurrentPassword, withSignedSession } from '@/lib/server/signedRoute';

const route = {
  schema: opaqueEnvelopeSchema,
  tag: 'api/account/password',
  fallback: 'Não foi possível alterar a senha',
  invalidMessage: 'Dados de senha inválidos',
};

/** Changes the password. The API ends every session, so this browser forgets its own. */
export function POST(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    await backendFetch('/account/password', {
      method: 'PATCH',
      body: input,
      session,
      signed,
    }).catch(atCurrentPassword);
    await forgetSession(session.contextId);
    return NextResponse.json({ data: { reauthenticationRequired: true } });
  });
}
