// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ON_SESSION,
  SESSION,
  backendError,
  backendMock,
  cacheMock,
  mockBackend,
  replayMock,
  resetActionHarness,
  sessionCookieNames,
  signIn,
  signOut,
  signedRequest,
} from '@/test/actionHarness';
import { IMAGE_ID, POST_ID, postFixture } from '@/test/posts';
import { testBrowserKey } from '@/test/sealedSession';
import { PATCH as updateAccountProfile } from './account/profile/route';
import { PATCH as updateFaithCommunity } from './faith-communities/[id]/route';
import { POST as createFaithCommunity } from './faith-communities/route';
import { DELETE as deleteProject, PATCH as updateProject } from './impact-projects/[id]/route';
import { POST as createProject } from './impact-projects/route';
import { POST as completeUpload } from './media-assets/[id]/completion/route';
import { POST as requestUpload } from './media-assets/uploads/route';
import { PATCH as updateAbout } from './missionaries/about/route';
import { PATCH as updateContacts } from './missionaries/profile/route';
import { POST as createAgency } from './missionary-agencies/route';
import { DELETE as deletePost, PATCH as updatePost } from './posts/[id]/route';
import { POST as createPost } from './posts/route';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);

/**
 * Everything the public can see is changed only by the browser of the session (ADR-0012):
 * the rules below hold for each of these routes.
 */
type Change = {
  path: string;
  route: (request: Request) => Promise<Response>;
  method?: string;
  data?: Record<string, unknown>;
  /** What the API answers, and what the page gets from it. */
  answer: unknown;
  returned: unknown;
  /** Other data the route takes, up to its limits, with what the API gets when it differs. */
  accepts?: { data: Record<string, unknown>; sent?: Record<string, unknown> }[];
  /** Data the route must refuse before the API hears of it. */
  refuses: Record<string, unknown>[];
  /** Cached pages that show this content. */
  expires?: string[];
  status?: number;
};
type Route<P> = (request: Request, context: { params: Promise<P> }) => Promise<Response>;
const withId =
  (route: Route<{ id: string }>, id: string): Change['route'] =>
  (request) =>
    route(request, { params: Promise.resolve({ id }) });

const PROFILE = ['profile:ana'];
const unknownField = { other: 1 };
const ID = '019a0000-0000-7000-8000-0000000000c1';
const ENVELOPE = 'jwe.sealed.envelope.0123456789abcdef';
const project = { id: ID, title: 'Poço em Moxico' };
const community = { id: ID, name: 'Igreja Batista Central' };
const agency = { id: ID, name: 'JMN' };
const missionary = { id: ID, aboutMe: 'Sirvo no sertão' };
const ticket = { mediaAsset: { id: IMAGE_ID }, upload: { method: 'PUT', url: 'https://s.test/f' } };
const place = { city: 'Juazeiro', state: 'BA', country: 'Brasil' };
const upload = (purpose: string, fileSizeBytes: number, mimeType = 'image/webp') => ({
  purpose,
  mimeType,
  fileSizeBytes,
});
const MB = 1024 * 1024;
const VIDEO = 'https://youtu.be/';
/** The longest texts a project takes. */
const longest = {
  title: 'x'.repeat(255),
  description: 'x'.repeat(10_000),
  videoUrl: VIDEO.padEnd(2048, 'x'),
};
const spaced = { title: ' Poço ', description: ' Água ', videoUrl: ` ${VIDEO} ` };
const trimmed = { title: 'Poço', description: 'Água', videoUrl: VIDEO };
const tooLong = Object.entries(longest).map(([field, text]) => ({
  ...trimmed,
  [field]: `${text}x`,
}));
const empty = [
  { ...trimmed, title: ' ' },
  { ...trimmed, description: ' ' },
];

const CHANGES: Record<string, Change> = {
  'POST /posts': {
    path: '/api/posts',
    route: createPost,
    data: { content: 'Notícias do campo', imageAssetIds: [IMAGE_ID] },
    answer: { data: { post: postFixture } },
    returned: postFixture,
    refuses: [
      { content: '' },
      { content: 'x'.repeat(5001) },
      { content: 'ok', imageAssetIds: [IMAGE_ID, IMAGE_ID] },
      { content: 'ok', missionaryId: IMAGE_ID },
    ],
    expires: PROFILE,
  },
  [`PATCH /posts/${POST_ID}`]: {
    path: `/api/posts/${POST_ID}`,
    route: withId(updatePost, POST_ID),
    method: 'PATCH',
    data: { content: 'Editado', imageAssetIds: [], highlightLink: null },
    answer: { data: { post: postFixture } },
    returned: postFixture,
    refuses: [{ content: '' }, { content: 'ok', ...unknownField }],
    expires: PROFILE,
  },
  [`DELETE /posts/${POST_ID}`]: {
    path: `/api/posts/${POST_ID}`,
    route: withId(deletePost, POST_ID),
    method: 'DELETE',
    answer: { message: 'ok' },
    returned: { id: POST_ID },
    refuses: [unknownField],
    expires: PROFILE,
  },
  'POST /impact-projects': {
    path: '/api/impact-projects',
    route: createProject,
    data: { title: 'Poço em Moxico', description: 'Água', coverImageAssetId: ID },
    answer: { data: { impactProject: project } },
    returned: { impactProject: project },
    accepts: [
      { data: { ...longest, coverImageAssetId: ID } },
      { data: { ...spaced, coverImageAssetId: ID }, sent: { ...trimmed, coverImageAssetId: ID } },
    ],
    refuses: [
      { title: 'Sem capa', description: 'Água' },
      ...[...tooLong, ...empty].map((texts) => ({ ...texts, coverImageAssetId: ID })),
    ],
    expires: PROFILE,
    status: 201,
  },
  [`PATCH /impact-projects/${ID}`]: {
    path: `/api/impact-projects/${ID}`,
    route: withId(updateProject, ID),
    method: 'PATCH',
    data: { videoUrl: null },
    answer: { data: { impactProject: project } },
    returned: { impactProject: project },
    accepts: [{ data: longest }, { data: spaced, sent: trimmed }],
    refuses: [{ title: '' }, ...tooLong, ...empty],
    expires: PROFILE,
  },
  [`DELETE /impact-projects/${ID}`]: {
    path: `/api/impact-projects/${ID}`,
    route: withId(deleteProject, ID),
    method: 'DELETE',
    answer: { message: 'ok' },
    returned: { id: ID },
    refuses: [unknownField],
    expires: PROFILE,
  },
  'POST /media-assets/uploads': {
    path: '/api/media-assets/uploads',
    route: requestUpload,
    data: upload('POST_IMAGE', 10 * MB),
    answer: { data: ticket },
    returned: ticket,
    accepts: [
      ...['image/jpeg', 'image/png', 'image/webp'].map((type) => ({
        data: upload('IMPACT_PROJECT_COVER', 10 * MB, type),
      })),
      { data: upload('PROFILE_PICTURE', 5 * MB) },
    ],
    refuses: [
      upload('IMPACT_PROJECT_COVER', 1, 'image/svg+xml'),
      upload('POST_IMAGE', 10 * MB + 1),
      upload('IMPACT_PROJECT_COVER', 10 * MB + 1),
      upload('PROFILE_PICTURE', 5 * MB + 1),
      upload('POST_IMAGE', 0),
      upload('POST_IMAGE', 1, 'image/svg+xml'),
      upload('DOCUMENT', 1),
    ],
  },
  [`POST /media-assets/${ID}/completion`]: {
    path: `/api/media-assets/${ID}/completion`,
    route: withId(completeUpload, ID),
    answer: { data: { mediaAsset: { id: ID } } },
    returned: { mediaAsset: { id: ID } },
    refuses: [unknownField],
    status: 202,
  },
  'POST /missionary-agencies': {
    path: '/api/missionary-agencies',
    route: createAgency,
    data: { name: 'JMN', city: 'Rio' },
    answer: { data: { missionaryAgency: { ...agency, city: 'Rio' } } },
    returned: agency,
    refuses: [{ name: ' ' }],
    expires: ['catalog:missionaryAgencies'],
  },
  'POST /faith-communities': {
    path: '/api/faith-communities',
    route: createFaithCommunity,
    data: { name: community.name, pastorName: 'Pr. Ana', pastorPhone: '+5521912345678' },
    answer: { data: { faithCommunity: { ...community, city: 'Rio' } } },
    returned: community,
    refuses: [
      { name: 'Igreja', pastorPhone: '+5521912345678' },
      { name: 'Igreja', pastorName: 'Pr. Ana', pastorPhone: '21 9123' },
    ],
    expires: ['catalog:faithCommunities'],
  },
  [`PATCH /faith-communities/${ID}`]: {
    path: `/api/faith-communities/${ID}`,
    route: withId(updateFaithCommunity, ID),
    method: 'PATCH',
    data: { name: community.name, pastorName: null, pastorPhone: null },
    answer: { data: { faithCommunity: community } },
    returned: community,
    refuses: [{ name: '' }, { name: 'Igreja', pastorPhone: '+5521912345678' }],
    expires: ['catalog:faithCommunities', ...PROFILE],
  },
  'PATCH /missionaries/profile': {
    path: '/api/missionaries/profile',
    route: updateContacts,
    method: 'PATCH',
    data: { publicEmail: 'contato@missao.org', publicPhone: null, publicPhoneIsWhatsapp: false },
    answer: { data: { missionary } },
    returned: { missionary },
    refuses: [{ publicPhone: '21 9999-9999' }],
    expires: PROFILE,
  },
  'PATCH /missionaries/about': {
    path: '/api/missionaries/about',
    route: updateAbout,
    method: 'PATCH',
    data: { lifeVerse: null, workAddress: place, encryptedEnvelope: ENVELOPE },
    answer: { data: { missionary, workAddress: place } },
    returned: { missionary, workAddress: place },
    refuses: [
      { originLocation: '   ' },
      { missionaryAgencyId: 'outra' },
      { workAddress: place },
      { workAddress: { ...place, zip: '48900-000' }, encryptedEnvelope: ENVELOPE },
    ],
    expires: PROFILE,
  },
  'PATCH /account/profile': {
    path: '/api/account/profile',
    route: updateAccountProfile,
    method: 'PATCH',
    data: { biography: null, profilePictureId: IMAGE_ID },
    answer: { data: { user: { username: 'ana' } } },
    returned: { user: { username: 'ana' } },
    refuses: [{ profilePictureId: 'foto' }, { username: 'Ana Souza' }],
    expires: PROFILE,
  },
};

const send = async (
  { path, route, method, data = {} }: Change,
  parts: Parameters<typeof signedRequest>[1] = {}
) => route(await signedRequest(path, { method, data, ...parts }));
const owner = { 'GET /account/profile': () => ({ data: { user: { username: 'ana' } } }) };
const callsTo = (api: string) => {
  const [method, path] = api.split(' ');
  return backendMock.backendFetch.mock.calls
    .filter(([to, options]) => to === path && options?.method === method)
    .map(([, options]) => options);
};

beforeEach(resetActionHarness);

describe.each(Object.entries(CHANGES))('%s', (api, change) => {
  it('is sent signed for this session, and the public pages show it at once', async () => {
    mockBackend({ ...owner, [api]: () => change.answer });
    const response = await send(change);
    expect(response.status).toBe(change.status ?? 200);
    await expect(response.json()).resolves.toEqual({ data: change.returned });
    const [sent, ...again] = callsTo(api);
    expect(again).toEqual([]);
    expect(sent).toMatchObject({
      session: ON_SESSION,
      signed: { browserKey: SESSION.browserKey },
    });
    expect(sent.body).toEqual(change.data);
    expect(cacheMock.revalidateTag.mock.calls).toEqual(
      (change.expires ?? []).map((tag) => [tag, { expire: 0 }])
    );
  });

  it('is refused with copied cookies, and when it arrives twice', async () => {
    const stolen = await send(change, { privateJwk: testBrowserKey().privateJwk });
    expect(stolen.status).toBe(403);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();

    mockBackend({ ...owner, [api]: () => change.answer });
    const request = await signedRequest(change.path, { method: change.method, data: change.data });
    await change.route(request.clone());
    signIn();
    expect((await change.route(request)).status).toBe(409);
    expect(callsTo(api)).toHaveLength(1);
  });

  it('needs a session, and pauses without losing it when repetition cannot be checked', async () => {
    replayMock.reserve.mockResolvedValue('unknown');
    const paused = await send(change);
    expect(paused.status).toBe(503);
    await expect(paused.json()).resolves.toMatchObject({
      message: expect.stringContaining('Nada foi alterado'),
    });
    expect(sessionCookieNames()).not.toEqual([]);

    const request = await signedRequest(change.path, { method: change.method, data: change.data });
    signOut();
    expect((await change.route(request)).status).toBe(401);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it.runIf(change.accepts)('takes everything up to its limits', async () => {
    for (const { data, sent = data } of change.accepts!) {
      mockBackend({ ...owner, [api]: () => change.answer });
      expect((await send(change, { data })).status).toBe(change.status ?? 200);
      expect(callsTo(api).at(-1).body).toEqual(sent);
    }
  });

  it('refuses forged data before the API hears of it', async () => {
    for (const data of change.refuses) expect((await send(change, { data })).status).toBe(422);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('passes on the reason of the API, sends nothing again and keeps the pages as they are', async () => {
    const body = { code: 'E_LIMIT', message: 'Limite atingido' };
    mockBackend({
      ...owner,
      [api]: () => {
        throw backendError(409, body);
      },
    });
    const response = await send(change);
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject(body);
    expect(callsTo(api)).toHaveLength(1);
    expect(cacheMock.revalidateTag).not.toHaveBeenCalled();
  });
});

it.each([
  ['a post', [updatePost, deletePost]],
  ['a project', [updateProject, deleteProject]],
  ['a church', [updateFaithCommunity]],
  ['an upload', [completeUpload]],
])('the address of %s must be an id', async (_what, routes) => {
  for (const route of routes) {
    const at = { params: Promise.resolve({ id: '../account' }) };
    expect((await route(await signedRequest('/api/x'), at)).status).toBe(422);
  }
  expect(backendMock.backendFetch).not.toHaveBeenCalled();
});

it('a new username takes the old public address down too', async () => {
  const { path, route, method } = CHANGES['PATCH /account/profile'];
  const user = (username: string) => () => ({ data: { user: { username } } });
  mockBackend({
    'GET /account/profile': user('ana_old'),
    'PATCH /account/profile': user('ana_new'),
  });
  await route(await signedRequest(path, { method, data: { username: 'ana_new' } }));
  // The old address is asked for before the change, as the person signed in.
  expect(backendMock.backendFetch.mock.calls[0]).toEqual([
    '/account/profile',
    { session: ON_SESSION },
  ]);
  expect(cacheMock.revalidateTag.mock.calls.map(([tag]) => tag)).toEqual([
    'profile:ana_old',
    'profile:ana_new',
  ]);
});

it('a saved text stays saved when the public address cannot be found', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockBackend({
    'PATCH /missionaries/about': () => ({ data: { missionary } }),
    'GET /account/profile': () => {
      throw backendError(500, { message: 'boom' });
    },
  });
  expect((await send(CHANGES['PATCH /missionaries/about'])).status).toBe(200);
  expect(cacheMock.revalidateTag).not.toHaveBeenCalled();
  vi.mocked(console.error).mockRestore();
});
