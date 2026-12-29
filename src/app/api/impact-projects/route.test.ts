import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { GET as GET_ONE } from './[id]/route';
import { ON_SESSION, backendMock, pageRequest, resetActionHarness } from '@/test/actionHarness';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
const backendFetch = backendMock.backendFetch;

const ID = '018f0000-0000-7000-8000-000000000001';
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (url: string, method: string, body?: unknown) =>
  pageRequest(url, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  resetActionHarness();
});

describe('GET /api/impact-projects', () => {
  it('forwards only the supported filters and returns data with cursor meta', async () => {
    vi.mocked(backendFetch).mockResolvedValue({
      data: { impactProjects: [{ id: ID }] },
      meta: { nextCursor: null, hasMore: false },
    });

    const res = await GET(req('/api/impact-projects?missionaryId=m1&limit=1&evil=1', 'GET'));

    expect(vi.mocked(backendFetch).mock.calls[0][0]).toBe(
      '/viewer/impact-projects?missionaryId=m1&limit=1'
    );
    expect(vi.mocked(backendFetch).mock.calls[0][1]).toMatchObject({ session: ON_SESSION });
    expect(await res.json()).toEqual({
      data: [{ id: ID }],
      meta: { nextCursor: null, hasMore: false },
    });
  });
});

describe('GET /api/impact-projects without filters', () => {
  it('asks the backend for the plain list', async () => {
    vi.mocked(backendFetch).mockResolvedValue({
      data: { impactProjects: [] },
      meta: { nextCursor: null, hasMore: false },
    });

    await GET(req('/api/impact-projects?search=', 'GET'));

    expect(vi.mocked(backendFetch).mock.calls[0][0]).toBe('/viewer/impact-projects');
  });
});

describe('/api/impact-projects/[id]', () => {
  it('rejects an id that is not a uuid', async () => {
    expect((await GET_ONE(req('/x', 'GET'), ctx('abc'))).status).toBe(422);
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it('loads one project for its owner', async () => {
    vi.mocked(backendFetch).mockResolvedValue({
      data: { impactProject: { id: ID, title: 'Poço' } },
    });

    const res = await GET_ONE(req('/x', 'GET'), ctx(ID));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      data: { impactProject: { id: ID, title: 'Poço' } },
    });
    expect(vi.mocked(backendFetch).mock.calls[0]).toEqual([
      `/viewer/impact-projects/${ID}`,
      { session: ON_SESSION },
    ]);
  });
});
