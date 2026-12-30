import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import {
  SessionReconcile,
  SessionResume,
  SessionUnavailable,
} from '@/components/auth/SessionRecovery';
import { SESSION_CONFLICT_PATH, homePathForRole, isAdminPreview } from '@/lib/auth/rbac';
import { readPageAccess } from '@/lib/server/session';
import type { BackendRole } from '@/types/backend';

/**
 * Renders a private page only with one valid session of the right role (ADR-0010). An
 * access that ended is renewed by the browser first, without a login form. The API still
 * authorizes every request. Render it inside `<Suspense>`.
 */
export default async function PrivateArea({
  role,
  nested = false,
  children,
}: {
  role: BackendRole;
  /** Inside a layout that already has the page's `<main>`. */
  nested?: boolean;
  children: ReactNode;
}) {
  const screen = (content: ReactNode) =>
    nested ? content : <main id="main-content">{content}</main>;

  const access = await readPageAccess();
  switch (access.kind) {
    // Logging out renders the page again without cookies.
    case 'anonymous':
      if (role === 'ADMIN' && isAdminPreview()) return children;
      return redirect('/login');
    case 'renew':
      return screen(<SessionResume key={access.contextId} contextId={access.contextId} />);
    case 'several':
      return screen(<SessionReconcile />);
    case 'conflict':
      return redirect(SESSION_CONFLICT_PATH);
    case 'unavailable':
      return screen(<SessionUnavailable />);
    case 'open':
      if (access.session.role !== role) redirect(homePathForRole(access.session.role));
      return children;
  }
}
