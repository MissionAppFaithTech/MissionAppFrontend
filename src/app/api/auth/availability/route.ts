/** Only tells that this site answers: signing out needs it, but not the API (ADR-0010). */
export const GET = () =>
  new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
