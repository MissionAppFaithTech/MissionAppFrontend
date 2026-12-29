import { renew } from '@/lib/server/renewal';

/** Renews the session. The browser calls it under a lock shared by its tabs (ADR-0010). */
export const POST = (request: Request) => renew(request, '/auth/refresh');
