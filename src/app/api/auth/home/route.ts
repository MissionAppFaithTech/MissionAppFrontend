import { homePathForRole } from '@/lib/auth/rbac';
import { getCurrentUser } from '@/lib/server/session';

/**
 * Where the logo leads from a page built in advance (ADR-0011): that page is the same for
 * everyone, so who opened it is only read here, when someone presses the logo.
 */
export async function GET() {
  const { role } = await getCurrentUser();
  return new Response(null, {
    status: 307,
    headers: { Location: homePathForRole(role), 'Cache-Control': 'private, no-store' },
  });
}
