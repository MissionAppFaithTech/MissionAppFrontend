import { NextResponse } from 'next/server';
import { z } from 'zod';
import { endRemotely, forgetSession } from '@/lib/server/sessionTokens';
import { withSignedSession } from '@/lib/server/signedRoute';

const route = {
  schema: z.strictObject({}),
  tag: 'api/auth/logout',
  fallback: 'Não foi possível sair',
};

/**
 * Ends the page's session. This browser always leaves, even when the API does not
 * confirm; another session, started in another tab, is left as it is.
 */
export function POST(request: Request) {
  return withSignedSession(
    request,
    route,
    async ({ session, signed }) => {
      const confirmed = await endRemotely(session, signed);
      await forgetSession(session.contextId);
      return NextResponse.json({ data: { confirmed } });
    },
    { expiredAccess: true }
  );
}
