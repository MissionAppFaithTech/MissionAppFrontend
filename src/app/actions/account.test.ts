import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backendError,
  backendMock,
  cacheMock,
  cookieWrites,
  mockBackend,
  resetActionHarness,
} from '@/test/actionHarness';
import { registerMissionaryAction } from './account';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const SEALED_ENVELOPE = 'jwe.sealed.envelope.payload.0123456789abcdef';

beforeEach(() => {
  resetActionHarness();
});

describe('registerMissionaryAction', () => {
  const AGENCY_ID = '019a0000-0000-7000-8000-00000000a001';
  const COMMUNITY_ID = '019a0000-0000-7000-8000-00000000c001';
  const input = {
    fullName: 'João Missionário',
    username: 'joao_missao',
    gender: 'MALE' as const,
    identityType: 'CPF' as const,
    aboutMe: 'Evangelismo no interior',
    missionaryAgencyId: AGENCY_ID,
    faithCommunityId: COMMUNITY_ID,
    encryptedEnvelope: SEALED_ENVELOPE,
  };
  /** The account waits for approval: no tokens come back. */
  const created = () => ({ data: { next: 'await_approval', user: { id: 'usr-7' } } });

  it('signs up in one request with sealed PII and leaves no cookie behind', async () => {
    mockBackend({ 'POST /accounts/missionaries': created });

    await expect(registerMissionaryAction(input)).resolves.toEqual({
      ok: true,
      data: { next: 'await_approval' },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledTimes(1);
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/accounts/missionaries', {
      method: 'POST',
      body: input,
      headers: {},
    });
    expect(cookieWrites).toEqual([]);
    // Existing catalog items: the cached searches stay valid.
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
  });

  it('sends a new agency and community (with the pastor) instead of ids', async () => {
    mockBackend({ 'POST /accounts/missionaries': created });
    const { missionaryAgencyId: _a, faithCommunityId: _c, ...rest } = input;

    await registerMissionaryAction({
      ...rest,
      missionaryAgency: { name: ' Nova Agência ', city: 'Recife' },
      faithCommunity: { name: 'Nova Igreja', pastorName: 'Pr. Ana', pastorPhone: '+5521912345678' },
    });

    expect(backendMock.backendFetch.mock.calls[0][1].body).toMatchObject({
      missionaryAgency: { name: 'Nova Agência', city: 'Recife' },
      faithCommunity: { name: 'Nova Igreja', pastorName: 'Pr. Ana', pastorPhone: '+5521912345678' },
      encryptedEnvelope: SEALED_ENVELOPE,
    });
    expect(cacheMock.updateTag.mock.calls).toEqual([
      ['catalog:missionaryAgencies'],
      ['catalog:faithCommunities'],
    ]);
  });

  it.each([
    ['no agency', { missionaryAgencyId: undefined }, 'missionaryAgencyId'],
    [
      'an agency id and a new agency',
      { missionaryAgency: { name: 'Outra' } },
      'missionaryAgencyId',
    ],
    [
      'a community id and a new community',
      { faithCommunity: { name: 'Outra' } },
      'faithCommunityId',
    ],
    [
      'a pastor phone without the name',
      {
        faithCommunityId: undefined,
        faithCommunity: { name: 'Igreja', pastorPhone: '+5521912345678' },
      },
      'faithCommunity',
    ],
  ])('rejects %s before calling the API', async (_case, override, field) => {
    const result = await registerMissionaryAction({ ...input, ...override });

    expect(result).toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados de cadastro inválidos',
    });
    expect(result.ok === false && result.fieldErrors).toHaveProperty(field);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('rejects plaintext birthDate, identityDocument or email at the BFF boundary', async () => {
    const leakyInput = {
      ...input,
      email: 'joao@example.com',
      birthDate: '1990-12-25',
      identityDocument: '52998224725',
    } as unknown as Parameters<typeof registerMissionaryAction>[0];

    await expect(registerMissionaryAction(leakyInput)).resolves.toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados de cadastro inválidos',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('maps the field errors of the transaction and sets no cookie', async () => {
    mockBackend({
      'POST /accounts/missionaries': () => {
        throw backendError(422, {
          message: 'Validation failure',
          code: 'E_VALIDATION_ERROR',
          errors: [
            { field: 'email', rule: 'database.unique', message: 'taken' },
            { field: 'missionaryAgency.name', rule: 'required', message: 'required' },
          ],
        });
      },
    });

    const result = await registerMissionaryAction(input);

    expect(result).toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: {
        email: 'Este e-mail já está em uso.',
        'missionaryAgency.name': 'Campo obrigatório.',
      },
    });
    expect(cookieWrites).toEqual([]);
  });

  it('explains the sign-up rate limit in Portuguese', async () => {
    mockBackend({
      'POST /accounts/missionaries': () => {
        throw backendError(429, { message: 'Too many requests', code: 'E_TOO_MANY_REQUESTS' });
      },
    });

    const result = await registerMissionaryAction(input);

    expect(result).toMatchObject({ ok: false, status: 429 });
    expect(result.ok === false && result.message).toMatch(/muitas tentativas/i);
  });
});
