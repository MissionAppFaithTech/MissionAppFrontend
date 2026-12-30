import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { SessionConflict, SessionUnavailable } from '@/components/auth/SessionRecovery';
import { homePathForRole } from '@/lib/auth/rbac';
import { getCurrentUser, readPageAccess } from '@/lib/server/session';
import { actionKeys, issueClearReceipt } from '@/lib/session/clearReceipt';
import { SessionKeyUnavailableError } from '@/lib/session/sealedSession';

async function receiptForNow(): Promise<string | null> {
  try {
    return await issueClearReceipt((await headers()).get('cookie') ?? '', actionKeys());
  } catch (error) {
    if (error instanceof SessionKeyUnavailableError) return null;
    throw error;
  }
}

/** The screen only while there is a conflict; otherwise the place where the person belongs. */
export default async function SessionConflictGate() {
  const { kind } = await readPageAccess();
  if (kind === 'anonymous') redirect('/login');
  if (kind === 'open' || kind === 'renew') redirect(homePathForRole((await getCurrentUser()).role));
  const receipt = kind === 'unavailable' ? null : await receiptForNow();
  return receipt ? <SessionConflict receipt={receipt} /> : <SessionUnavailable />;
}
