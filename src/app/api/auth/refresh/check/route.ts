import { checkRenewal } from '@/lib/server/renewal';

/** Tells whether a renewal whose answer was lost took place (ADR-0012). */
export const POST = (request: Request) => checkRenewal(request);
