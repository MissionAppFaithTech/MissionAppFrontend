import { NextResponse } from 'next/server';
import { z } from 'zod';
import { backendFetch } from '@/lib/api/backend';
import { withSession } from '@/lib/api/bff';

const confirmedSchema = z.object({
  data: z.object({
    session: z.object({ role: z.enum(['ADMIN', 'MISSIONARY', 'SUPPORTER']) }),
  }),
});

/** Asks the API whether the session is still open, for a tab that did not open it itself. */
export function GET(request: Request) {
  return withSession(
    request,
    'api/auth/session GET',
    'Estamos restabelecendo o acesso. Tente novamente em instantes.',
    async (session) => {
      const { data } = confirmedSchema.parse(await backendFetch('/auth/session', { session }));
      return NextResponse.json({ data: { role: data.session.role } });
    }
  );
}
