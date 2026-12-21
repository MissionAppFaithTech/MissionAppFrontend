'use client';

import { useState, type ElementType } from 'react';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import DynamicFeedOutlinedIcon from '@mui/icons-material/DynamicFeedOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import VolunteerActivismOutlinedIcon from '@mui/icons-material/VolunteerActivismOutlined';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import { useViewerSession } from '@/components/auth/useAuthGate';
import MissionaryCampaignSection from '@/components/campaign/MissionaryCampaignSection';
import ExampleDataBadge from '@/components/common/ExampleDataBadge';
import GuestCtaBanner from '@/components/common/GuestCtaBanner';
import MissionaryAboutSection from '@/components/profile/MissionaryAboutSection';
import ProfileSummaryCard from '@/components/profile/ProfileSummaryCard';
import PublicImpactProject from '@/components/profile/PublicImpactProject';
import PublicMissionaryPosts from '@/components/profile/PublicMissionaryPosts';
import { getMockCampaignForMissionary } from '@/mocks/campaign';
import type { PostsPage } from '@/schemas/post.schema';
import type { CampaignData } from '@/types/campaign';
import type { ImpactProjectData, ProfileData } from '@/types/profile';

type TabKey = 'sobre' | 'projetos' | 'postagens' | 'campanha';

const TABS: { key: TabKey; label: string; mobileLabel?: string; icon: ElementType }[] = [
  { key: 'sobre', label: 'Sobre', icon: InfoOutlinedIcon },
  {
    key: 'projetos',
    label: 'Projetos de Impacto',
    mobileLabel: 'Projetos',
    icon: VolunteerActivismOutlinedIcon,
  },
  { key: 'postagens', label: 'Postagens', icon: DynamicFeedOutlinedIcon },
  { key: 'campanha', label: 'Campanha', icon: CampaignOutlinedIcon },
];

type PublicMissionaryProfileViewProps = {
  profile: ProfileData;
  /** The missionary's real project (RF 9.3); `null` when there is none. */
  impactProject: ImpactProjectData | null;
  /** The first page of real posts; `null` when the server could not read them. */
  initialPosts: PostsPage | null;
  /** No campaign API yet: example data, labelled as such, unless given. */
  campaign?: CampaignData | null;
};

/**
 * A missionary's public profile, the same page for everyone (RF 1.4, RF 10):
 * visitors read it all and are asked to log in only to interact (RF 1.4.1);
 * members follow, like and report from it. Renders without waiting for the
 * session, so the page stays prerendered (ADR-0005).
 */
export default function PublicMissionaryProfileView({
  profile,
  impactProject,
  initialPosts,
  campaign,
}: PublicMissionaryProfileViewProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('sobre');
  const viewer = useViewerSession();
  const missionaryCampaign =
    campaign === undefined ? getMockCampaignForMissionary(profile.username) : campaign;

  return (
    <Stack spacing={{ xs: 2, sm: 2.5 }}>
      <ProfileSummaryCard profile={profile} isOwnProfile={false} />

      {/* Only a visitor is invited to sign up (RF 1.4.1); a member already has an account. */}
      {viewer?.status === 'anonymous' ? (
        <GuestCtaBanner
          title="Crie sua conta para acompanhar"
          description="Com uma conta você segue missionários, recebe atualizações do campo e apoia campanhas diretamente pelo app."
          buttonText="Criar conta"
          buttonHref="/select-role"
        />
      ) : null}

      <Paper
        elevation={0}
        sx={{
          borderRadius: { xs: 2, sm: 3 },
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: 'var(--app-shadow-sm)',
          overflow: 'hidden',
          bgcolor: 'background.paper',
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_, next: TabKey) => setActiveTab(next)}
          variant="scrollable"
          scrollButtons={false}
          aria-label="Abas do perfil do missionário"
          sx={{
            minHeight: { xs: 48, sm: 52 },
            '& .MuiTabs-indicator': { height: 3, bgcolor: 'accent.main' },
            '& .MuiTab-root': {
              minHeight: { xs: 48, sm: 52 },
              minWidth: { xs: 'max-content', md: 0 },
              px: { xs: 2, sm: 3 },
              color: 'var(--app-nav-rest)',
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
              fontWeight: 700,
              flex: { md: 1 },
              maxWidth: 'none',
              gap: 0.75,
              '& .MuiSvgIcon-root': { fontSize: { xs: 18, sm: 20 } },
            },
            '& .Mui-selected': { color: 'accent.main' },
          }}
        >
          {TABS.map(({ key, label, mobileLabel, icon: Icon }) => (
            <Tab
              key={key}
              value={key}
              icon={<Icon aria-hidden />}
              iconPosition="start"
              label={
                <span>
                  <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                    {label}
                  </Box>
                  <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                    {mobileLabel ?? label}
                  </Box>
                </span>
              }
              disableRipple
            />
          ))}
        </Tabs>
      </Paper>

      {activeTab === 'sobre' && <MissionaryAboutSection data={profile.about} />}

      {activeTab === 'projetos' && (
        <PublicImpactProject
          project={impactProject}
          missionaryName={profile.displayName}
          username={profile.username}
        />
      )}

      {activeTab === 'postagens' && (
        <PublicMissionaryPosts
          username={profile.username}
          missionaryName={profile.displayName}
          avatarUrl={profile.avatarUrl}
          initialPage={initialPosts}
        />
      )}

      {activeTab === 'campanha' && (
        <>
          {/* No campaign API yet (header, "Sobre", project and posts are real). */}
          {campaign === undefined ? (
            <ExampleDataBadge subject="campanha" sx={{ alignSelf: 'flex-start' }} />
          ) : null}
          <MissionaryCampaignSection
            campaign={missionaryCampaign}
            missionaryName={profile.displayName}
            isOwnProfile={false}
          />
        </>
      )}
    </Stack>
  );
}
