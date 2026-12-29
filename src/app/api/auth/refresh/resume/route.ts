import { renew } from '@/lib/server/renewal';

/** Repeats a renewal whose answer was lost: brings the same token (ADR-0012). */
export const POST = (request: Request) => renew(request, '/auth/refresh/resume');
