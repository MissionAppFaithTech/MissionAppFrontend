import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import PrivateArea from '@/components/auth/PrivateArea';
import { SessionEnded } from '@/components/auth/SessionRecovery';
import MissionaryProfileLayout, {
  MissionaryProfileLoading,
} from '@/components/profile/MissionaryProfileLayout';
import { loadMyProfile } from '@/lib/server/profile';

/**
 * The owner's profile is read on the server for every page of the area
 * (ADR-0005). Saving calls `router.refresh()`, which renders this again with the
 * new data. `PrivateArea` keeps visitors and other roles out.
 */
export default function ProfileLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<MissionaryProfileLoading />}>
      <PrivateArea role="MISSIONARY">
        <OwnerProfile>{children}</OwnerProfile>
      </PrivateArea>
    </Suspense>
  );
}

async function OwnerProfile({ children }: { children: ReactNode }) {
  const result = await loadMyProfile();
  if (result.kind === 'anonymous') redirect('/login');
  if (result.kind === 'expired') {
    return (
      <main id="main-content">
        <SessionEnded />
      </main>
    );
  }

  return (
    // Keyed by account: login/logout are soft navigations and Next.js keeps the
    // client state of this area, so another account must start from scratch.
    <MissionaryProfileLayout
      key={result.kind === 'ok' ? (result.profile.userId ?? result.profile.username) : result.kind}
      profile={result.kind === 'ok' ? result.profile : undefined}
      error={result.kind === 'error' ? result.message : undefined}
    >
      {children}
    </MissionaryProfileLayout>
  );
}
