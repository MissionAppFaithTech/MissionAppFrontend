import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  ON_SESSION,
  backendError,
  backendMock,
  cacheMock,
  mockBackend,
  resetActionHarness,
} from '@/test/actionHarness';
import {
  updateAboutAction,
  updatePublicContactsAction,
  updateWorkAddressAction,
} from './missionary';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const AGENCY_ID = '018f0000-0000-7000-8000-00000000a6e1';
const SEALED_ENVELOPE = 'jwe.sealed.workaddress.envelope.0123456789abcdef';
const missionary = { id: 'mis-1', aboutMe: 'Sirvo no sertão' };
const owner = () => ({ data: { user: { username: 'ana' } } });

beforeEach(() => {
  resetActionHarness();
});

describe('public profile saves', () => {
  it('saves the public contacts, expires the public profile and re-renders', async () => {
    mockBackend({
      'PATCH /missionaries/profile': () => ({ data: { missionary } }),
      'GET /account/profile': owner,
    });

    const result = await updatePublicContactsAction(CONTEXT, {
      publicEmail: 'contato@missao.org',
      publicPhone: null,
      publicPhoneIsWhatsapp: false,
    });

    expect(result).toEqual({ ok: true, data: { missionary } });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/missionaries/profile', {
      method: 'PATCH',
      body: { publicEmail: 'contato@missao.org', publicPhone: null, publicPhoneIsWhatsapp: false },
      session: ON_SESSION,
    });
    expect(cacheMock.updateTag).toHaveBeenCalledWith('profile:ana');
    expect(cacheMock.refresh).toHaveBeenCalledTimes(1);
  });

  it('rejects a public phone outside E.164', async () => {
    await expect(
      updatePublicContactsAction(CONTEXT, { publicPhone: '21 9999-9999' })
    ).resolves.toMatchObject({ ok: false, status: 422, message: 'Contatos públicos inválidos' });
  });

  it('saves the "Sobre" fields with trimmed text and nulls', async () => {
    mockBackend({
      'PATCH /missionaries/about': () => ({ data: { missionary } }),
      'GET /account/profile': owner,
    });

    await updateAboutAction(CONTEXT, { aboutMe: '  Sirvo no sertão ', lifeVerse: null });

    expect(backendMock.backendFetch).toHaveBeenCalledWith('/missionaries/about', {
      method: 'PATCH',
      body: { aboutMe: 'Sirvo no sertão', lifeVerse: null },
      session: ON_SESSION,
    });
    expect(cacheMock.refresh).toHaveBeenCalled();
  });

  it('rejects an empty origin (short fields need a value or null)', async () => {
    await expect(updateAboutAction(CONTEXT, { originLocation: '   ' })).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { originLocation: expect.any(String) },
    });
  });

  it('saves agency, community and public workAddress with sealed zip/district in the same request', async () => {
    const publicWorkAddress = {
      city: 'Juazeiro',
      state: 'BA',
      country: 'Brasil',
    };
    const payload = {
      missionary,
      workAddress: { ...publicWorkAddress, zip: null, district: null },
      missionaryAgency: { id: AGENCY_ID, name: 'JOCUM' },
      faithCommunity: null,
    };
    mockBackend({
      'PATCH /missionaries/about': () => ({ data: payload }),
      'GET /account/profile': owner,
    });

    await expect(
      updateAboutAction(CONTEXT, {
        missionaryAgencyId: AGENCY_ID,
        faithCommunityId: null,
        workAddress: publicWorkAddress,
        encryptedEnvelope: SEALED_ENVELOPE,
      })
    ).resolves.toEqual({ ok: true, data: payload });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/missionaries/about', {
      method: 'PATCH',
      body: {
        missionaryAgencyId: AGENCY_ID,
        faithCommunityId: null,
        workAddress: publicWorkAddress,
        encryptedEnvelope: SEALED_ENVELOPE,
      },
      session: ON_SESSION,
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalledWith(
      '/missionaries/work-address',
      expect.anything()
    );
    expect(cacheMock.updateTag).toHaveBeenCalledWith('profile:ana');
  });

  it('rejects plaintext workAddress.zip/district, workAddress without envelope, and invalid agency id', async () => {
    await expect(
      updateAboutAction(CONTEXT, {
        workAddress: {
          zip: '48900-000',
          district: 'Centro',
          city: 'Juazeiro',
          state: 'BA',
          country: 'BR',
        },
        encryptedEnvelope: SEALED_ENVELOPE,
      } as unknown as Parameters<typeof updateAboutAction>[1])
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
    });

    await expect(
      updateAboutAction(CONTEXT, {
        workAddress: { city: 'Juazeiro', state: 'BA', country: 'BR' },
      })
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { encryptedEnvelope: expect.any(String) },
    });

    await expect(
      updateAboutAction(CONTEXT, { missionaryAgencyId: 'outra' })
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { missionaryAgencyId: expect.any(String) },
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('updates workAddress via sealed envelope endpoint and rejects plaintext zip/district', async () => {
    const workAddress = {
      id: 'wa-1',
      city: 'Juazeiro',
      state: 'BA',
      country: 'Brasil',
      zip: null,
      district: null,
    };
    mockBackend({
      'PATCH /missionaries/work-address': () => ({ data: { workAddress } }),
      'GET /account/profile': owner,
    });

    await expect(
      updateWorkAddressAction(CONTEXT, {
        city: 'Juazeiro',
        state: 'BA',
        country: 'Brasil',
        encryptedEnvelope: SEALED_ENVELOPE,
      })
    ).resolves.toEqual({ ok: true, data: { workAddress } });

    await expect(
      updateWorkAddressAction(CONTEXT, {
        city: 'Juazeiro',
        state: 'BA',
        country: 'Brasil',
        zip: '48900-000',
        encryptedEnvelope: SEALED_ENVELOPE,
      } as unknown as Parameters<typeof updateWorkAddressAction>[1])
    ).resolves.toMatchObject({ ok: false, status: 422 });
  });

  it('still re-renders when the username lookup fails after saving', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({
      'PATCH /missionaries/about': () => ({ data: { missionary } }),
      'GET /account/profile': () => {
        throw backendError(500, { message: 'boom' });
      },
    });

    await expect(updateAboutAction(CONTEXT, { lifeVerse: 'Fp 4:13' })).resolves.toMatchObject({
      ok: true,
    });
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
    expect(cacheMock.refresh).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it('neither expires the cache nor re-renders when the save fails', async () => {
    mockBackend({
      'PATCH /missionaries/about': () => {
        throw backendError(422, { message: 'Validation failure', code: 'E_VALIDATION_ERROR' });
      },
    });

    await expect(updateAboutAction(CONTEXT, { lifeVerse: 'Fp 4:13' })).resolves.toMatchObject({
      ok: false,
      status: 422,
    });
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
    expect(cacheMock.refresh).not.toHaveBeenCalled();
  });
});
