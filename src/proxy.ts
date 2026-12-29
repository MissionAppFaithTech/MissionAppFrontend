import { NextResponse, type NextRequest } from 'next/server';
import { accessDecision } from '@/lib/auth/rbac';
import { contentPolicy, REPORTING_ENDPOINTS } from '@/lib/security/contentPolicy';
import { isSessionCookie } from '@/lib/session/names';

/**
 * Guides navigation only (ADR-0010): a visitor who opens a private page goes to login
 * and comes back afterwards. It looks at which cookies exist and never opens, renews or
 * writes one; the page reads the session, and the API authorizes every request.
 *
 * Every page also leaves with its script rules (ADR-0011).
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = request.cookies.getAll().some(({ name }) => isSessionCookie(name));
  // A redirected Server Action would fail as if the connection were down: it answers by itself.
  const isAction = request.headers.has('next-action');
  if (pathname.startsWith('/api/')) return NextResponse.next();
  if (signedIn || isAction) return withPolicy(request);

  const decision = accessDecision(null, pathname, search);
  if (decision.allow) return withPolicy(request);
  return NextResponse.redirect(new URL(decision.redirectTo, request.url));
}

const POLICY = 'content-security-policy';

/** The page with its script rules, and the one-time code that Next.js puts in its scripts. */
function withPolicy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const policy = contentPolicy(request.nextUrl.pathname, nonce);

  const headers = new Headers(request.headers);
  // Next.js reads the code from here: a visitor must not choose it.
  headers.delete('content-security-policy-report-only');
  headers.set(POLICY, policy);
  headers.set('x-nonce', nonce);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set(POLICY, policy);
  response.headers.set('reporting-endpoints', REPORTING_ENDPOINTS);
  return response;
}

export const config = {
  // Every page and BFF route; static files and images are skipped.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|llms.txt|llms-full.txt|.*\\.(?:png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp4|webm|pdf)$).*)',
  ],
};
