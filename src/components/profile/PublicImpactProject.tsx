'use client';

import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import EmptyState from '@/components/common/EmptyState';
import ImpactProjectCard from '@/components/profile/ImpactProjectCard';
import type { FinancialConfigData, ImpactProjectData } from '@/types/profile';

type PublicImpactProjectProps = {
  /** The missionary's project from the API; `null` when there is none to show. */
  project: ImpactProjectData | null;
  missionaryName: string;
  /** Handle of the missionary so "Ofertar" loads real public donation details. */
  username?: string;
  /** Pix and bank details for "Ofertar"; overrides API lookup when provided. */
  financialConfig?: FinancialConfigData;
};

/**
 * A missionary's impact project as others see it (RF 9.3): anyone reads it,
 * opens the photos, plays the video and opens "Ofertar"; "Denunciar" asks a
 * visitor to log in (RF 1.4.1). Needs no session to render.
 */
export default function PublicImpactProject({
  project,
  missionaryName,
  username,
  financialConfig,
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
    <ImpactProjectCard
      project={project}
      isOwnProfile={false}
      missionaryName={missionaryName}
      missionaryUsername={username}
      financialConfig={financialConfig}
    />
  );
}
