import { NextResponse } from 'next/server';
import { backendFetch } from '@/lib/api/backend';
import { expireProfileOf, ownerUsername } from '@/lib/server/profileCache';
import { forgetSession } from '@/lib/server/sessionTokens';
import { atCurrentPassword, withSignedSession } from '@/lib/server/signedRoute';
import { closeAccountEnvelopeInputSchema } from '@/schemas/actions.schema';
import type { AccountClosure } from '@/types/account';

const route = {
  schema: closeAccountEnvelopeInputSchema,
  tag: 'api/account/closure',
  fallback: 'Não foi possível encerrar a conta',
  invalidMessage: 'Confirme o encerramento da conta',
};

/** Closes the account (RF 15.5): the session ends and the public profile goes away. */
export function POST(request: Request) {
  return withSignedSession(request, route, async ({ session, signed, input }) => {
    // Read before closing: afterwards the account no longer answers.
    const username = await ownerUsername(session);
    const { encryptedEnvelope } = input;
    const { data } = await backendFetch<{ data: { closure: AccountClosure } }>('/account', {
      method: 'DELETE',
      body: { encryptedEnvelope },
      session,
      signed,
    }).catch(atCurrentPassword);
    await forgetSession(session.contextId);
    expireProfileOf(username);
    return NextResponse.json({ data: { closure: data.closure } });
  });
}
