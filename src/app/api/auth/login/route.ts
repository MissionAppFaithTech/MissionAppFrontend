import { NextResponse } from 'next/server';
import type { AuthUser } from '@/lib/api/auth-response';
import { openSessionWith } from '@/lib/server/sessionTokens';
import { withSignedEntry } from '@/lib/server/signedRoute';
import { loginInputSchema } from '@/schemas/actions.schema';

/** Signs in with the key that signed the request (ADR-0012). */
export function POST(request: Request) {
  const route = {
    schema: loginInputSchema,
    tag: 'api/auth/login',
    fallback: 'Não foi possível conectar ao servidor de autenticação',
    invalidMessage: 'Dados de login inválidos',
  };
  return withSignedEntry(request, route, async (signed, { encryptedEnvelope, farewell }) => {
    const { data, ...session } = await openSessionWith<{ user: AuthUser }>(signed, {
      path: '/auth/login',
      body: { encryptedEnvelope },
      farewell,
    });
    return NextResponse.json({ data: { user: data.user, ...session } });
  });
}
