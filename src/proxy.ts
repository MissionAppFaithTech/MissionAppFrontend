import { NextResponse, type NextRequest } from 'next/server';
import { accessDecision } from '@/lib/auth/rbac';
import { isSessionCookie } from '@/lib/session/names';

/**
 * Guides navigation only (ADR-0010): a visitor who opens a private page goes to login
 * and comes back afterwards. It looks at which cookies exist and never opens, renews or
 * writes one; the page reads the session, and the API authorizes every request.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedIn = request.cookies.getAll().some(({ name }) => isSessionCookie(name));
  // A redirected Server Action would fail as if the connection were down: it answers by itself.
  const isAction = request.headers.has('next-action');
  if (signedIn || isAction || pathname.startsWith('/api/')) return NextResponse.next();

  const decision = accessDecision(null, pathname, search);
  if (decision.allow) return NextResponse.next();
  return NextResponse.redirect(new URL(decision.redirectTo, request.url));
}

export const config = {
  // Every page and BFF route; static files and images are skipped.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|llms.txt|llms-full.txt|.*\\.(?:png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp4|webm|pdf)$).*)',
  ],
};
