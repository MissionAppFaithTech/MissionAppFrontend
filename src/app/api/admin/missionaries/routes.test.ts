// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  ON_SESSION,
  SESSION,
  backendError,
  backendMock,
  mockBackend,
  resetActionHarness,
  signedRequest,
} from '@/test/actionHarness';
import { testBrowserKey } from '@/test/sealedSession';
import { GET as list } from './route';
import { POST as approve } from './[id]/approval/route';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);

const id = randomUUID();
const waiting = {
  id,
  fullName: 'Ana Carolina Silva',
  username: 'ana.silva',
  agency: { id: randomUUID(), name: 'Agência Esperança' },
  createdAt: '2026-12-30T12:00:00.000Z',
};
const page = { data: { missionaries: [waiting] }, meta: { nextCursor: null, hasMore: false } };

beforeEach(resetActionHarness);

describe('GET /api/admin/missionaries', () => {
  const ask = (query = '', headers: Record<string, string> = { 'x-missionapp-context': CONTEXT }) =>
    list(new Request(`https://localhost/api/admin/missionaries${query}`, { headers }));

  it('reads who waits, with the session of the page', async () => {
    mockBackend({ 'GET /admin/missionaries?status=pending&limit=20': () => page });
    const response = await ask();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(page);
    expect(backendMock.backendFetch.mock.calls[0][1]).toEqual({ session: ON_SESSION });
  });

  it('asks for the next page, and nothing the person cannot choose', async () => {
    mockBackend({ 'GET /admin/missionaries?status=pending&limit=20&cursor=abc': () => page });
    expect((await ask('?cursor=abc')).status).toBe(200);
    const refused = await ask('?status=approved');
    expect(refused.status).toBe(422);
    await expect(refused.json()).resolves.toEqual({ message: 'Filtros inválidos' });
  });

  it('is refused to a page of another session, and keeps the refusal of the API', async () => {
    expect((await ask('', { 'x-missionapp-context': randomUUID() })).status).toBe(409);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    mockBackend({
      'GET /admin/missionaries?status=pending&limit=20': () => {
        throw backendError(403, { code: 'E_AUTHORIZATION_FAILURE' });
      },
    });
    expect((await ask()).status).toBe(403);
  });

  it('says what failed when the API does not', async () => {
    mockBackend({
      'GET /admin/missionaries?status=pending&limit=20': () => {
        throw new Error('broken');
      },
    });
    await expect((await ask()).json()).resolves.toMatchObject({
      message: 'Não foi possível carregar os cadastros',
    });
  });
});

describe('POST /api/admin/missionaries/[id]/approval', () => {
  const encryptedEnvelope = 'jwe.sealed.envelope.0123456789abcdef';
  const API = `POST /admin/missionaries/${id}/approve`;
  const send = async (parts = {}, target: string = id) =>
    approve(
      await signedRequest(`/api/admin/missionaries/${target}/approval`, {
        data: { encryptedEnvelope },
        ...parts,
      }),
      { params: Promise.resolve({ id: target }) }
    );

  it('sends the sealed password with the signature of the browser', async () => {
    mockBackend({ [API]: () => null });
    const response = await send();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { id } });
    expect(backendMock.backendFetch).toHaveBeenCalledExactlyOnceWith(
      `/admin/missionaries/${id}/approve`,
      {
        method: 'POST',
        body: { encryptedEnvelope },
        session: ON_SESSION,
        signed: expect.objectContaining({ browserKey: SESSION.browserKey }),
      }
    );
  });

  it('is refused with copied cookies, a bad id or an open password, before the API', async () => {
    const refused = [
      await send({ privateJwk: testBrowserKey().privateJwk }),
      await send({}, 'not-an-id'),
      await send({ data: { currentPassword: 'open' } }),
    ];
    expect(refused.map(({ status }) => status)).toEqual([403, 422, 422]);
    await expect(refused[1].json()).resolves.toMatchObject({ message: 'Cadastro inválido' });
    await expect(refused[2].json()).resolves.toMatchObject({
      message: 'Confirme a aprovação com a sua senha',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('points a wrong password at its field', async () => {
    mockBackend({
      [API]: () => {
        throw backendError(422, {
          code: 'E_VALIDATION_ERROR',
          errors: [{ field: 'currentPassword', rule: 'current_password', message: 'incorrect' }],
        });
      },
    });
    const response = await send();
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      fieldErrors: { currentPassword: expect.any(String) },
    });
  });

  it('says what failed when the API does not', async () => {
    mockBackend({
      [API]: () => {
        throw new Error('broken');
      },
    });
    await expect((await send()).json()).resolves.toMatchObject({
      message: 'Não foi possível aprovar o cadastro',
    });
  });
});
