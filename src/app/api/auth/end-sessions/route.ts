import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { forgetSession } from '@/lib/server/sessionTokens';
import { withSignedSession } from '@/lib/server/signedRoute';

const route = {
  schema: z.strictObject({}),
  tag: 'api/auth/end-sessions',
  fallback: 'Não foi possível encerrar as sessões',
};

/** Ends every session, including this one, so its cookies are cleared too. */
export function POST(request: Request) {
  return withSignedSession(request, route, async ({ session, signed }) => {
    await backendFetch('/auth/sessions', { method: 'DELETE', session, signed });
    await forgetSession(session.contextId);
    return NextResponse.json({ data: { message: 'Todas as sessões foram encerradas.' } });
  });
}
