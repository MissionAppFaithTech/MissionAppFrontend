// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LAPSED,
  ON_SESSION,
  SESSION,
  backendError,
  backendMock,
  cacheMock,
  cookieWrites,
  mockBackend,
  replayMock,
  resetActionHarness,
  sessionCookieNames,
  signedRequest,
  signIn,
  signOut,
} from '@/test/actionHarness';
import { testBrowserKey } from '@/test/sealedSession';
import { POST as saveDonation } from '../missionaries/donation-settings/route';
import { POST as closeAccount } from './closure/route';
import { POST as changeEmail } from './email/route';
import { POST as changePassword } from './password/route';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);
vi.mock('@/lib/server/replayStore', async () => (await import('@/test/actionHarness')).replayMock);

const encryptedEnvelope = 'jwe.sealed.envelope.0123456789abcdef';
const profile = () => ({ data: { user: { username: 'ana' } } });
const savedDonation = {
  missionaryId: '019a0000-0000-7000-8000-000000000001',
  revision: 4,
  donationMessage: 'Obrigado por apoiar!',
  pix: { status: 'ACTIVE', keyType: 'EMAIL', key: null },
  bankTransfer: { status: 'PENDING' },
};

type Route = (request: Request) => Promise<Response>;
type Change = {
  path: string;
  route: Route;
  data: Record<string, unknown>;
  api: string;
  invalid: string;
  failed: string;
};
const EMAIL: Change = {
  path: '/api/account/email',
  route: changeEmail,
  data: { encryptedEnvelope },
  api: 'PATCH /account/email',
  invalid: 'Envelope de e-mail inválido',
  failed: 'Não foi possível alterar o e-mail',
};
const PASSWORD: Change = {
  path: '/api/account/password',
  route: changePassword,
  data: { encryptedEnvelope },
  api: 'PATCH /account/password',
  invalid: 'Dados de senha inválidos',
  failed: 'Não foi possível alterar a senha',
};
const CLOSURE: Change = {
  path: '/api/account/closure',
  route: closeAccount,
  data: { role: 'missionary', encryptedEnvelope },
  api: 'DELETE /account',
  invalid: 'Confirme o encerramento da conta',
  failed: 'Não foi possível encerrar a conta',
};
const DONATION: Change = {
  path: '/api/missionaries/donation-settings',
  route: saveDonation,
  data: { donationMessage: 'Obrigado por apoiar!', encryptedEnvelope },
  api: 'PATCH /missionaries/donation-settings',
  invalid: 'Dados de doação inválidos.',
  failed: 'Não foi possível salvar suas configurações de doação.',
};
const CHANGES = [EMAIL, PASSWORD, CLOSURE, DONATION].map((change) => [change.api, change] as const);

const send = async ({ path, route, data }: Change, parts = {}) =>
  route(await signedRequest(path, { data, ...parts }));
/** What the API received, signature included. */
const sentTo = (api: string) => {
  const [method, path] = api.split(' ');
  const call = backendMock.backendFetch.mock.calls.find(
    ([to, options]) => to === path && options?.method === method
  );
  return call?.[1];
};

beforeEach(resetActionHarness);

describe.each(CHANGES)('%s', (_api, change) => {
  it('is refused with copied cookies, before the API hears of it', async () => {
    const response = await send(change, { privateJwk: testBrowserKey().privateJwk });
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ code: 'E_INVALID_SIGNATURE' });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(cookieWrites).toEqual([]);
  });

  it('is refused the second time the same request arrives', async () => {
    mockBackend({ 'GET /account/profile': profile, [change.api]: () => ({ data: {} }) });
    const request = await signedRequest(change.path, { data: change.data });
    await change.route(request.clone());
    // Someone who captured the request would still have the cookies.
    signIn();
    backendMock.backendFetch.mockClear();
    expect((await change.route(request)).status).toBe(409);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('pauses when nobody can tell whether it is repeated, and says nothing changed', async () => {
    replayMock.reserve.mockResolvedValue('unknown');
    const response = await send(change);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      code: 'E_AUTH_UNAVAILABLE',
      message:
        'Esta alteração está temporariamente indisponível. Nada foi alterado. Tente novamente em instantes.',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
    expect(sessionCookieNames()).not.toEqual([]);

    replayMock.reserve.mockResolvedValue({ retryAfterSeconds: 40 });
    const starting = await send(change);
    expect(starting.headers.get('retry-after')).toBe('40');
    await expect(starting.json()).resolves.toMatchObject({ retryAfterSeconds: 40 });
  });

  it('never carries a private field in the open', async () => {
    const data = { ...change.data, currentPassword: 'Senha123!' };
    const refused = await send(change, { data });
    expect(refused.status).toBe(422);
    await expect(refused.json()).resolves.toMatchObject({ message: change.invalid });
    const { encryptedEnvelope: _sealed, ...open } = change.data;
    expect((await send(change, { data: open })).status).toBe(422);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('says what failed when the API answers without a reason', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockBackend({
      'GET /account/profile': profile,
      [change.api]: () => {
        throw backendError(503, null);
      },
    });
    const response = await send(change);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ message: change.failed });
    expect(sessionCookieNames()).not.toEqual([]);
    vi.mocked(console.error).mockRestore();
  });

  it('needs an open session', async () => {
    const request = await signedRequest(change.path, { data: change.data });
    signOut();
    expect((await change.route(request)).status).toBe(401);
    expect((await send(change, { session: LAPSED })).status).toBe(401);
  });

  it('a wrong current password keeps the session and points at the field', async () => {
    const answers = [
      backendError(400, { message: 'Invalid user credentials', code: 'E_INVALID_CREDENTIALS' }),
      backendError(422, {
        message: 'Validation failure',
        code: 'E_VALIDATION_ERROR',
        errors: [{ field: 'currentPassword', rule: 'current_password', message: 'Wrong' }],
      }),
    ];
    for (const answer of answers) {
      mockBackend({
        'GET /account/profile': profile,
        [change.api]: () => {
          throw answer;
        },
      });
      const response = await send(change);
      expect(response.status).toBe(answer.status);
      await expect(response.json()).resolves.toMatchObject({
        fieldErrors: { currentPassword: 'A senha atual está incorreta.' },
      });
    }
    expect(cookieWrites).toEqual([]);
    expect(cacheMock.revalidateTag).not.toHaveBeenCalled();
  });
});

describe.each([
  ['e-mail', EMAIL],
  ['password', PASSWORD],
])('a changed %s', (_name, change) => {
  it('ends every session, so this browser forgets its own', async () => {
    mockBackend({ [change.api]: () => null });
    const response = await send(change);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ data: { reauthenticationRequired: true } });
    expect(sentTo(change.api)).toMatchObject({
      body: { encryptedEnvelope },
      session: ON_SESSION,
      signed: { browserKey: SESSION.browserKey },
    });
    expect(sessionCookieNames()).toEqual([]);
  });
});

describe('closing the account', () => {
  it('ends the session and takes the public profile down', async () => {
    mockBackend({
      'GET /account/profile': profile,
      'DELETE /account': () => ({ data: { closure: 'DEACTIVATED' } }),
    });
    await expect((await send(CLOSURE)).json()).resolves.toEqual({
      data: { closure: 'DEACTIVATED' },
    });
    expect(sentTo('DELETE /account')).toMatchObject({
      body: { encryptedEnvelope },
      session: ON_SESSION,
      signed: { browserKey: SESSION.browserKey },
    });
    expect(cacheMock.revalidateTag).toHaveBeenCalledWith('profile:ana', { expire: 0 });
    expect(sessionCookieNames()).toEqual([]);
  });

  it('a supporter is deleted only with the confirmation word', async () => {
    mockBackend({
      'GET /account/profile': profile,
      'DELETE /account': () => ({ data: { closure: 'DELETED' } }),
    });
    const data = { role: 'supporter', encryptedEnvelope };
    const refused = await send(CLOSURE, { data: { ...data, confirmation: 'sim' } });
    expect(refused.status).toBe(422);
    await expect(refused.json()).resolves.toMatchObject({
      fieldErrors: { confirmation: 'Digite EXCLUIR para confirmar a exclusão permanente.' },
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();

    const confirmed = await send(CLOSURE, { data: { ...data, confirmation: 'EXCLUIR' } });
    await expect(confirmed.json()).resolves.toEqual({ data: { closure: 'DELETED' } });
  });
});

describe('saving the donation settings', () => {
  it('returns what was saved and expires the public profile', async () => {
    mockBackend({
      'GET /account/profile': profile,
      [DONATION.api]: () => ({ data: { donationSettings: savedDonation } }),
    });
    const response = await send(DONATION);
    await expect(response.json()).resolves.toMatchObject({
      data: {
        revision: 4,
        financial: { supporterMessage: 'Obrigado por apoiar!', pix: { enabled: true } },
      },
    });
    expect(sentTo(DONATION.api)).toMatchObject({
      body: DONATION.data,
      session: ON_SESSION,
      signed: { browserKey: SESSION.browserKey },
    });
    expect(cacheMock.revalidateTag).toHaveBeenCalledWith('profile:ana', { expire: 0 });
    expect(sessionCookieNames()).not.toEqual([]);
  });

  it('names every refused field as the API does, and refuses a message that is too long', async () => {
    mockBackend({
      [DONATION.api]: () => {
        throw backendError(422, {
          code: 'E_VALIDATION_ERROR',
          message: 'Erro de validação',
          errors: [{ field: 'pix.key', message: 'CPF inválido para chave Pix.' }],
        });
      },
    });
    await expect((await send(DONATION)).json()).resolves.toMatchObject({
      fieldErrors: { 'pix.key': 'CPF inválido para chave Pix.' },
    });
    const long = await send(DONATION, {
      data: { donationMessage: 'a'.repeat(501), encryptedEnvelope },
    });
    expect(long.status).toBe(422);
    await expect(long.json()).resolves.toMatchObject({
      fieldErrors: { donationMessage: expect.any(String) },
    });
  });

  it('never carries the version in the open: only the sealed one counts', async () => {
    const response = await send(DONATION, { data: { ...DONATION.data, revision: 3 } });
    expect(response.status).toBe(422);
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });
});
