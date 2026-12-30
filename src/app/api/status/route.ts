import { NextResponse } from 'next/server';
import { siteStatus } from '@/lib/server/siteStatus';

/** Public, without cookies: a page that waits for the services asks here (ADR-0014). */
export async function GET() {
  return NextResponse.json(await siteStatus(), { headers: { 'Cache-Control': 'no-store' } });
}
