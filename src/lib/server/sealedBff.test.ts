import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearRefreshCache } from '@/lib/api/bff';
import {
  ACCESS,
  authCookiesCleared,
  backendError,
  backendMock,
  mockBackend,
  resetActionHarness,
  setSession,
} from '@/test/actionHarness';
import { proxySealedRead } from './sealedBff';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

beforeEach(() => {
  clearRefreshCache();
  resetActionHarness();
});

describe('proxySealedRead', () => {
  const options = {
    backendPath: '/account/profile',
    logTag: 'api/test-sealed',
    fallbackMessage: 'Erro ao carregar dados selados.',
  };

  it('rejects requests missing x-client-encryption-key with 422 and no-store headers', async () => {
    const req = new Request('http://localhost/api/account/profile/sensitive');
    const res = await proxySealedRead(req, options);

    expect(res.status).toBe(422);
    expect(res.headers.get('cache-control')).toBe('no-store, private');
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('forwards x-client-encryption-key with session token and returns opaque encryptedPii', async () => {
    mockBackend({
      'GET /account/profile': () => ({
        data: { user: { id: 'u1', email: null }, encryptedPii: 'jwe.opaque.token.12345' },
      }),
    });

    const req = new Request('http://localhost/api/account/profile/sensitive', {
      headers: { 'x-client-encryption-key': 'base64url-ephemeral-spki' },
    });
    const res = await proxySealedRead(req, options);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store, private');
    expect(json).toEqual({ data: { encryptedPii: 'jwe.opaque.token.12345' } });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/account/profile', {
      accessToken: ACCESS,
      headers: { 'x-client-encryption-key': 'base64url-ephemeral-spki' },
    });
  });

  it('supports pickData for returning redacted metadata alongside encryptedPii', async () => {
    mockBackend({
      'GET /missionaries/donation-settings': () => ({
        data: {
          donationSettings: { missionaryId: 'm1', donationMessage: 'Oi' },
          encryptedPii: 'jwe.donation.12345',
        },
      }),
    });

    const req = new Request('http://localhost/api/missionaries/donation-settings/sensitive', {
      headers: { 'x-client-encryption-key': 'spki-key' },
    });
    const res = await proxySealedRead<{
      donationSettings: Record<string, unknown>;
      encryptedPii?: string;
    }>(req, {
      backendPath: '/missionaries/donation-settings',
      logTag: 'api/donation-sensitive',
      fallbackMessage: 'Falha.',
      pickData: (data) => ({
        donationSettings: data.donationSettings,
        encryptedPii: data.encryptedPii,
      }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: {
        donationSettings: { missionaryId: 'm1', donationMessage: 'Oi' },
        encryptedPii: 'jwe.donation.12345',
      },
    });
  });

  it('clears cookies and returns 401 when session is missing or expired', async () => {
    setSession();
    const req = new Request('http://localhost/api/account/profile/sensitive', {
      headers: { 'x-client-encryption-key': 'spki-key' },
    });
    const res = await proxySealedRead(req, options);

    expect(res.status).toBe(401);
    expect(authCookiesCleared()).toBe(true);
    expect(res.headers.get('cache-control')).toBe('no-store, private');
  });

  it('maps backend API errors and network failures with no-store headers', async () => {
    mockBackend({
      'GET /account/profile': () => {
        throw backendError(403, { message: 'Forbidden', code: 'E_FORBIDDEN' });
      },
    });

    const req = new Request('http://localhost/api/account/profile/sensitive', {
      headers: { 'x-client-encryption-key': 'spki-key' },
    });
    const forbiddenRes = await proxySealedRead(req, options);
    expect(forbiddenRes.status).toBe(403);
    expect(forbiddenRes.headers.get('cache-control')).toBe('no-store, private');

    vi.spyOn(console, 'error').mockImplementation(() => {});
    backendMock.backendFetch.mockRejectedValueOnce(new TypeError('network down'));
    const badGatewayRes = await proxySealedRead(req, options);
    expect(badGatewayRes.status).toBe(502);
    expect(await badGatewayRes.json()).toEqual({ message: options.fallbackMessage });
    vi.mocked(console.error).mockRestore();
  });
});
