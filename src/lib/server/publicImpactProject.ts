import { cacheLife, cacheTag } from 'next/cache';
import { publicBackendFetch } from '@/lib/api/public';
import { profileTag } from '@/lib/cache/tags';
import { toImpactProjectData } from '@/services/impactProject.service';
import type { BackendImpactProject } from '@/types/backend';
import type { ImpactProjectData } from '@/types/profile';

/**
 * A missionary's impact project as every visitor sees it (RF 9.3), read
 * anonymously from the public listing. Cached with the public profile
 * (`profile:<username>`, ADR-0004): the owner's saves expire both. `null` when
 * there is no visible project. Failures throw to the route's error boundary.
 */
export async function getPublicImpactProject(username: string): Promise<ImpactProjectData | null> {
  'use cache';
  const normalized = username.trim().toLowerCase();
  cacheTag(profileTag(normalized));
  cacheLife('public');

  // Same rule as the backend: anything else can never be a username.
  if (!/^[a-z0-9_]{3,32}$/.test(normalized)) return null;

  const query = new URLSearchParams({ username: normalized, limit: '1' });
  const result = await publicBackendFetch<{ data: { impactProjects: BackendImpactProject[] } }>(
    `/impact-projects?${query}`
  );
  const [project] = result.data.impactProjects;
  return project ? toImpactProjectData(project) : null;
}
