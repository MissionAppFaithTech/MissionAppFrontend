import type { Metadata } from 'next';
import { Suspense } from 'react';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Skeleton from '@mui/material/Skeleton';
import Stack from '@mui/material/Stack';
import Logo from '@/components/common/Logo';
import PageNavbar, { PageNavbarActions } from '@/components/layout/PageNavbar';
import ProfileAccountMenu from '@/components/profile/ProfileAccountMenu';
import ProfileSearchField from '@/components/profile/ProfileSearchField';
import { getPublicProfile } from '@/lib/server/publicProfile';
import { mockSupporterProfile } from '@/mocks/profile';
import { MissionaryProfileBody } from './MissionaryProfileContent';
import AccountScope from '@/components/auth/AccountScope';

type PageProps = {
  params: Promise<{ username: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const profile = await getPublicProfile(username);
  if (!profile) return { title: 'Perfil não encontrado', robots: { index: false } };

  return {
    title: `${profile.displayName} | Mission App`,
    description: `Perfil missionário de ${profile.displayName} visualizado por apoiador.`,
  };
}

function MissionaryProfileFallback() {
  return (
    <Stack spacing={2} role="status" aria-busy="true" aria-label="Carregando perfil do missionário">
      <Skeleton variant="rounded" sx={{ height: { xs: 160, md: 200 } }} />
      <Skeleton variant="rounded" sx={{ height: { xs: 240, md: 320 } }} />
    </Stack>
  );
}

export default function SupporterMissionaryPage({ params }: PageProps) {
  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      {/* TopBar Autenticado do Apoiador */}
      <PageNavbar maxWidth="lg">
        <Logo size="lg" variant="dark" />

        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}>
          <ProfileSearchField
            placeholder="Buscar missionários, projetos, campanhas..."
            maxWidth={{ xs: 150, sm: 240, md: 320 }}
          />
        </Box>

        <PageNavbarActions>
          <ProfileAccountMenu profile={mockSupporterProfile} />
        </PageNavbarActions>
      </PageNavbar>

      {/* Conteúdo do Perfil do Missionário */}
      <Container
        component="main"
        id="main-content"
        tabIndex={-1}
        maxWidth="lg"
        sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, sm: 4, md: 6 }, outline: 'none' }}
      >
        <Stack spacing={2}>
          <Suspense fallback={<MissionaryProfileFallback />}>
            {/* Viewer state (follow, prayers) belongs to the logged-in account. */}
            <AccountScope>
              <MissionaryProfileBody params={params} />
            </AccountScope>
          </Suspense>
        </Stack>
      </Container>
    </Box>
  );
}
