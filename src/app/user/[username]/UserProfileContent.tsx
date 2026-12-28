import { notFound } from 'next/navigation';
import Container from '@mui/material/Container';
import PublicMissionaryProfileView from '@/components/profile/PublicMissionaryProfileView';
import JsonLd, { generateProfilePageSchema } from '@/components/seo/JsonLd';
import { getPublicImpactProject } from '@/lib/server/publicImpactProject';
import { getPublicPosts } from '@/lib/server/publicPosts';
import { getPublicProfile } from '@/lib/server/publicProfile';
import { settleAll } from '@/lib/settleAll';

type UserProfileBodyProps = {
  params: Promise<{ username: string }>;
};

/**
 * A missionary's public profile, the one page for visitors and members alike
 * (RF 1.4): the backend's anonymous profile, impact project (RF 9.3) and first
 * page of posts, each cached per username (ADR-0004). The campaign tab has no
 * API yet and keeps example data, labelled as such in the view.
 */
export async function UserProfileContent({ username }: { username: string }) {
  const [profile, impactProject, initialPosts] = await settleAll([
    getPublicProfile(username),
    getPublicImpactProject(username),
    getPublicPosts(username),
  ]);
  if (!profile) notFound();

  // Structured data describes the profile itself (the project has no schema yet).
  const profileSchemas = generateProfilePageSchema(profile, `/user/${profile.username}`);

  return (
    <>
      <JsonLd data={profileSchemas} />
      <Container
        component="main"
        id="main-content"
        tabIndex={-1}
        maxWidth="lg"
        sx={{ px: { xs: 2, sm: 3 }, py: { xs: 2, sm: 4 }, outline: 'none' }}
      >
        <PublicMissionaryProfileView
          profile={profile}
          impactProject={impactProject}
          initialPosts={initialPosts}
        />
      </Container>
    </>
  );
}

/** Reads the route params inside the page `<Suspense>` boundary (ADR-0005). */
export async function UserProfileBody({ params }: UserProfileBodyProps) {
  const { username } = await params;
  return <UserProfileContent username={username} />;
}
