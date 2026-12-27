/**
 * True when a state-changing request came from a page of this site. Browsers
 * always send `Origin` on POST, so a missing one is refused too. The host is the
 * public one: `x-forwarded-host` when a proxy sits in front of Next.js, the same
 * rule Server Actions follow.
 */
export function isSameOrigin(headers: Pick<Headers, 'get'>): boolean {
  const site = headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return false;

  const host = headers.get('x-forwarded-host')?.split(',')[0]?.trim() || headers.get('host');
  const origin = headers.get('origin');
  if (!origin || !host || !URL.canParse(origin)) return false;
  return new URL(origin).host === host;
}
