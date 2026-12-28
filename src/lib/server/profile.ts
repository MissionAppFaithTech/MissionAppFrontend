import { unstable_rethrow } from 'next/navigation';
import { fetchAccountProfile } from '@/lib/api/accountProfile';
import { BackendApiError } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import { readPageAccess, sessionEnded } from '@/lib/server/session';
import { mapAccountProfile } from '@/services/profile.service';
import type { ProfileData } from '@/types/profile';

export type OwnerProfileResult =
  | { kind: 'ok'; profile: ProfileData }
  /** No usable session: the user logged out, or the access has just expired. */
  | { kind: 'anonymous' }
  /** The backend no longer accepts the session. */
  | { kind: 'expired' }
  | { kind: 'error'; message: string };

const LOAD_ERROR = 'Não foi possível carregar o seu perfil.';

/**
 * Loads the logged-in user's profile on the server (ADR-0005), inside a `PrivateArea`:
 * the access is valid there, so a 401 here means that the session ended.
 */
export async function loadMyProfile(): Promise<OwnerProfileResult> {
  const access = await readPageAccess();
  if (access.kind !== 'open') return { kind: 'anonymous' };

  try {
    return { kind: 'ok', profile: mapAccountProfile(await fetchAccountProfile(access.session)) };
  } catch (error) {
    // Next.js aborts request-time work when a prerender (e.g. the prefetched App
    // Shell) completes; that is not a failed load, so let Next handle it.
    unstable_rethrow(error);
    if (error instanceof BackendApiError) {
      if (sessionEnded(error)) return { kind: 'expired' };
      return { kind: 'error', message: toBffError(error.status, error.body, LOAD_ERROR).message };
    }
    console.error('[profile] load failed', error);
    return { kind: 'error', message: LOAD_ERROR };
  }
}
