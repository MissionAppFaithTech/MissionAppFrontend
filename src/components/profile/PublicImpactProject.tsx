'use client';

import { Suspense } from 'react';
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import EmptyState from '@/components/common/EmptyState';
import { useSession } from '@/components/auth/SessionProvider';
import ImpactProjectCard from '@/components/profile/ImpactProjectCard';
import type { ImpactProjectData } from '@/types/profile';

type PublicImpactProjectProps = {
  /** The missionary's project from the API; `null` when there is none to show. */
  project: ImpactProjectData | null;
  missionaryName: string;
  /** Profile username: login brings an anonymous visitor back to `/user/<username>`. */
  username: string;
};

/** The card with its actions as the session allows: open to a member, gated for a visitor. */
function SessionAwareCard({
  project,
  missionaryName,
  username,
}: PublicImpactProjectProps & { project: ImpactProjectData }) {
  const session = useSession();
  return (
    <ImpactProjectCard
      project={project}
      isOwnProfile={false}
      missionaryName={missionaryName}
      missionaryUsername={username}
      guestReturnTo={session.status === 'authenticated' ? undefined : `/user/${username}`}
    />
  );
}

/**
 * A missionary's impact project as others see it (RF 9.3): anyone reads it,
 * opens the photos and plays the video; "Ofertar" and "Denunciar" need an
 * account. While the session streams in (ADR-0005), the actions stay behind
 * login, the safe side.
 */
export default function PublicImpactProject({
  project,
  missionaryName,
  username,
}: PublicImpactProjectProps) {
  if (!project) {
    return (
      <EmptyState
        icon={VolunteerActivismOutlinedIcon}
        title="Nenhum projeto de impacto ainda"
        description={`${missionaryName} ainda não publicou um projeto de impacto.`}
        headingLevel="h2"
      />
    );
  }

  return (
    <Suspense
      fallback={
        <ImpactProjectCard
          project={project}
          isOwnProfile={false}
          missionaryName={missionaryName}
          missionaryUsername={username}
          guestReturnTo={`/user/${username}`}
        />
      }
    >
      <SessionAwareCard project={project} missionaryName={missionaryName} username={username} />
    </Suspense>
  );
}
