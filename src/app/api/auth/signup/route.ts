import { NextResponse } from 'next/server';
import type { AuthUser } from '@/lib/api/auth-response';
import { openSessionWith } from '@/lib/server/sessionTokens';
import { withSignedEntry } from '@/lib/server/signedRoute';
import { signupInputSchema } from '@/schemas/actions.schema';

/**
 * Creates a supporter, who is signed in right away: the account and its first session,
 * tied to the key that signed the request (ADR-0012), are created together.
 */
export function POST(request: Request) {
  const route = {
    schema: signupInputSchema,
    tag: 'api/auth/signup',
    fallback: 'Não foi possível conectar ao servidor de cadastro',
    invalidMessage: 'Dados de cadastro inválidos',
  };
  return withSignedEntry(request, route, async (signed, input) => {
    const { publicKey: _publicKey, farewell, ...body } = input;
    const { data, ...session } = await openSessionWith<{ user: AuthUser }>(signed, {
      path: '/accounts',
      body,
      farewell,
    });
    return NextResponse.json({ data: { user: data.user, ...session } }, { status: 201 });
  });
}
