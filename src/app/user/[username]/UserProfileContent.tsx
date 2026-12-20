import { notFound } from 'next/navigation';
import Container from '@mui/material/Container';
import VisitorProfileView from '@/components/profile/VisitorProfileView';
import JsonLd, { generateProfilePageSchema } from '@/components/seo/JsonLd';
import { getPublicImpactProject } from '@/lib/server/publicImpactProject';
import { getPublicProfile } from '@/lib/server/publicProfile';

type UserProfileBodyProps = {
  params: Promise<{ username: string }>;
};

/**
 * Public missionary profile for visitors, from the backend's anonymous profile
 * (ADR-0004, cached per username), with the missionary's real impact project
 * (RF 9.3). Tabs without an API yet (posts, campaign) keep example data,
 * labelled as such in the view.
 */
export async function UserProfileContent({ username }: { username: string }) {
  const [profile, impactProject] = await Promise.all([
    getPublicProfile(username),
    getPublicImpactProject(username),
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
        <VisitorProfileView profile={profile} impactProject={impactProject} />
      </Container>
    </>
  );
}

/** Reads the route params inside the page `<Suspense>` boundary (ADR-0005). */
export async function UserProfileBody({ params }: UserProfileBodyProps) {
  const { username } = await params;
  return <UserProfileContent username={username} />;
}
