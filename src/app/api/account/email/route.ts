import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { opaqueEnvelopeSchema } from '@/lib/server/sealedBff';
import { forgetSession } from '@/lib/server/sessionTokens';
import { atCurrentPassword, withSignedSession } from '@/lib/server/signedRoute';

const route = {
  schema: opaqueEnvelopeSchema,
  tag: 'api/account/email',
  fallback: 'Não foi possível alterar o e-mail',
  invalidMessage: 'Envelope de e-mail inválido',
};

/** Changes the sign-in e-mail. The API ends every session, so this browser forgets its own. */
export function POST(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    await backendFetch('/account/email', { method: 'PATCH', body: input, session, signed }).catch(
      atCurrentPassword
    );
    await forgetSession(session.contextId);
    return NextResponse.json({ data: { reauthenticationRequired: true } });
  });
}
