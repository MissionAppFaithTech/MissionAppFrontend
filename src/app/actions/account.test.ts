import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT,
  ON_SESSION,
  backendError,
  backendMock,
  cacheMock,
  cookieWrites,
  issuedSession,
  mockBackend,
  resetActionHarness,
  sessionCookieNames,
} from '@/test/actionHarness';
import {
  changeEmailAction,
  changePasswordAction,
  closeAccountAction,
  registerAccountAction,
  registerMissionaryAction,
  updateAccountProfileAction,
} from './account';

vi.mock('next/headers', async () => (await import('@/test/actionHarness')).headersMock);
vi.mock('next/cache', async () => (await import('@/test/actionHarness')).cacheMock);
vi.mock('@/lib/api/backend', async () => (await import('@/test/actionHarness')).backendMock);

const SEALED_ENVELOPE = 'jwe.sealed.envelope.payload.0123456789abcdef';

beforeEach(() => {
  resetActionHarness();
});

describe('registerAccountAction', () => {
  const input = {
    fullName: 'Ana Souza',
    username: 'ana_souza',
    gender: 'FEMALE' as const,
    encryptedEnvelope: SEALED_ENVELOPE,
  };
  const user = { id: 'usr-9', fullName: 'Ana Souza', email: null, role: 'SUPPORTER' };

  it('creates the account with sealed PII and logs the user in', async () => {
    mockBackend({
      'POST /accounts': () => ({ data: { user, ...issuedSession() } }),
    });

    await expect(registerAccountAction(input)).resolves.toEqual({ ok: true, data: { user } });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/accounts', {
      method: 'POST',
      body: input,
      headers: { 'x-missionapp-browser-binding': expect.stringMatching(/^[\w-]{43}$/) },
    });
    expect(sessionCookieNames()).toHaveLength(2);
  });

  it('rejects a username with a valid prefix followed by invalid characters', async () => {
    await expect(registerAccountAction({ ...input, username: 'ana-souza' })).resolves.toMatchObject(
      { ok: false, status: 422, message: 'Dados de cadastro inválidos' }
    );
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('rejects plaintext confidential fields at the Zero-Trust BFF boundary', async () => {
    const leakyInput = {
      ...input,
      email: 'ana@example.com',
      phoneNumber: '+5521987654321',
      password: 'Secret123!',
    } as unknown as Parameters<typeof registerAccountAction>[0];

    await expect(registerAccountAction(leakyInput)).resolves.toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados de cadastro inválidos',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('rejects a missing or malformed encryptedEnvelope', async () => {
    await expect(
      registerAccountAction({ ...input, encryptedEnvelope: 'short' })
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados de cadastro inválidos',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('maps a taken e-mail from the backend and sets no cookie', async () => {
    mockBackend({
      'POST /accounts': () => {
        throw backendError(422, {
          message: 'Validation failure',
          code: 'E_VALIDATION_ERROR',
          errors: [{ field: 'email', rule: 'database.unique', message: 'taken' }],
        });
      },
    });

    const result = await registerAccountAction(input);

    expect(result).toMatchObject({ ok: false, status: 422 });
    expect(result.ok === false && result.fieldErrors).toHaveProperty('email');
    expect(cookieWrites).toEqual([]);
  });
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

describe('changeEmailAction', () => {
  const input = {
    encryptedEnvelope: SEALED_ENVELOPE,
  };

  it('forwards the opaque envelope and drops the session the API has just ended', async () => {
    mockBackend({ 'PATCH /account/email': () => ({ data: { user: { id: 'usr-1' } } }) });

    await expect(changeEmailAction(CONTEXT, input)).resolves.toEqual({
      ok: true,
      data: { reauthenticationRequired: true },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/account/email', {
      method: 'PATCH',
      body: input,
      session: ON_SESSION,
    });
    expect(sessionCookieNames()).toEqual([]);
  });

  it('rejects plaintext email/currentPassword or malformed envelope on the server', async () => {
    const plaintextResult = await changeEmailAction(CONTEXT, {
      email: 'novo@example.com',
      currentPassword: 'Senha123!',
    } as unknown as Parameters<typeof changeEmailAction>[1]);

    expect(plaintextResult).toMatchObject({
      ok: false,
      status: 422,
      message: 'Envelope de e-mail inválido',
    });

    const shortResult = await changeEmailAction(CONTEXT, { encryptedEnvelope: 'curto' });
    expect(shortResult).toMatchObject({
      ok: false,
      status: 422,
      message: 'Envelope de e-mail inválido',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('maps taken email or wrong current password from the backend', async () => {
    mockBackend({
      'PATCH /account/email': () => {
        throw backendError(422, {
          message: 'Validation failure',
          code: 'E_VALIDATION_ERROR',
          errors: [
            { field: 'currentPassword', rule: 'current_password', message: 'Wrong password' },
          ],
        });
      },
    });

    await expect(changeEmailAction(CONTEXT, input)).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { currentPassword: 'A senha atual está incorreta.' },
    });
  });
});

describe('changePasswordAction', () => {
  const input = {
    encryptedEnvelope: SEALED_ENVELOPE,
  };

  it('changes the password via opaque envelope and clears the cookies, since every session ends', async () => {
    mockBackend({ 'PATCH /account/password': () => null });

    await expect(changePasswordAction(CONTEXT, input)).resolves.toEqual({
      ok: true,
      data: { reauthenticationRequired: true },
    });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/account/password', {
      method: 'PATCH',
      body: input,
      session: ON_SESSION,
    });
    expect(sessionCookieNames()).toEqual([]);
  });

  it('rejects plaintext passwords at the BFF boundary', async () => {
    const result = await changePasswordAction(CONTEXT, {
      currentPassword: 'Velha123!',
      newPassword: 'Nova1234!',
      newPasswordConfirmation: 'Nova1234!',
    } as unknown as Parameters<typeof changePasswordAction>[1]);

    expect(result).toMatchObject({
      ok: false,
      status: 422,
      message: 'Dados de senha inválidos',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('keeps the session and points at the current password when it is wrong', async () => {
    mockBackend({
      'PATCH /account/password': () => {
        throw backendError(400, {
          message: 'Invalid user credentials',
          code: 'E_INVALID_CREDENTIALS',
        });
      },
    });

    await expect(changePasswordAction(CONTEXT, input)).resolves.toMatchObject({
      ok: false,
      status: 400,
      fieldErrors: { currentPassword: 'A senha atual está incorreta.' },
    });
    expect(cookieWrites).toEqual([]);
  });
});

describe('closeAccountAction', () => {
  const profile = () => ({ data: { user: { username: 'ana' } } });

  it('deactivates a missionary account with sealed password, ends the session and expires the public profile', async () => {
    mockBackend({
      'GET /account/profile': profile,
      'DELETE /account': () => ({ data: { closure: 'DEACTIVATED' } }),
    });

    await expect(
      closeAccountAction(CONTEXT, { role: 'missionary', encryptedEnvelope: SEALED_ENVELOPE })
    ).resolves.toEqual({ ok: true, data: { closure: 'DEACTIVATED' } });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/account', {
      method: 'DELETE',
      body: { encryptedEnvelope: SEALED_ENVELOPE },
      session: ON_SESSION,
    });
    expect(cacheMock.updateTag).toHaveBeenCalledWith('profile:ana');
    expect(sessionCookieNames()).toEqual([]);
  });

  it('deletes a supporter account only with the confirmation word', async () => {
    mockBackend({
      'GET /account/profile': profile,
      'DELETE /account': () => ({ data: { closure: 'DELETED' } }),
    });

    await expect(
      closeAccountAction(CONTEXT, {
        role: 'supporter',
        encryptedEnvelope: SEALED_ENVELOPE,
        confirmation: 'sim',
      })
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { confirmation: 'Digite EXCLUIR para confirmar a exclusão permanente.' },
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();

    await expect(
      closeAccountAction(CONTEXT, {
        role: 'supporter',
        encryptedEnvelope: SEALED_ENVELOPE,
        confirmation: 'EXCLUIR',
      })
    ).resolves.toEqual({ ok: true, data: { closure: 'DELETED' } });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/account', {
      method: 'DELETE',
      body: { encryptedEnvelope: SEALED_ENVELOPE },
      session: ON_SESSION,
    });
  });

  it('rejects plaintext currentPassword without calling the backend', async () => {
    await expect(
      closeAccountAction(CONTEXT, {
        role: 'missionary',
        currentPassword: 'Senha123!',
        encryptedEnvelope: SEALED_ENVELOPE,
      } as unknown as Parameters<typeof closeAccountAction>[1])
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      message: 'Confirme o encerramento da conta',
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('keeps the session when the backend refuses the current password', async () => {
    mockBackend({
      'GET /account/profile': profile,
      'DELETE /account': () => {
        throw backendError(422, {
          message: 'Validation failure',
          code: 'E_VALIDATION_ERROR',
          errors: [
            { field: 'currentPassword', rule: 'current_password', message: 'Wrong password' },
          ],
        });
      },
    });

    await expect(
      closeAccountAction(CONTEXT, { role: 'missionary', encryptedEnvelope: SEALED_ENVELOPE })
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { currentPassword: 'A senha atual está incorreta.' },
    });
    expect(sessionCookieNames()).not.toEqual([]);
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
  });
});

describe('updateAccountProfileAction', () => {
  const saved = (username: string) => ({
    data: { user: { id: 'usr-1', fullName: 'Ana', username, biography: null } },
  });

  it('saves, expires the public profile and re-renders the page', async () => {
    mockBackend({ 'PATCH /account/profile': () => saved('ana') });

    const result = await updateAccountProfileAction(CONTEXT, {
      fullName: ' Ana ',
      biography: null,
    });

    expect(result).toEqual({ ok: true, data: saved('ana').data });
    expect(backendMock.backendFetch).toHaveBeenCalledWith('/account/profile', {
      method: 'PATCH',
      body: { fullName: 'Ana', biography: null },
      session: ON_SESSION,
    });
    expect(cacheMock.updateTag).toHaveBeenCalledWith('profile:ana');
    expect(cacheMock.refresh).toHaveBeenCalledTimes(1);
  });

  it('links a confirmed profile picture, or removes it with null', async () => {
    const PICTURE_ID = '019a0000-0000-7000-8000-0000000000f1';
    mockBackend({ 'PATCH /account/profile': () => saved('ana') });

    await expect(
      updateAccountProfileAction(CONTEXT, { profilePictureId: PICTURE_ID })
    ).resolves.toMatchObject({ ok: true });
    await updateAccountProfileAction(CONTEXT, { profilePictureId: null });

    expect(backendMock.backendFetch.mock.calls.map(([, options]) => options.body)).toEqual([
      { profilePictureId: PICTURE_ID },
      { profilePictureId: null },
    ]);
    expect(cacheMock.updateTag).toHaveBeenCalledWith('profile:ana');
  });

  it('links or unlinks a faith community on the account', async () => {
    const COMMUNITY_ID = '019a0000-0000-7000-8000-0000000000c1';
    mockBackend({ 'PATCH /account/profile': () => saved('ana') });

    await expect(
      updateAccountProfileAction(CONTEXT, { faithCommunityId: COMMUNITY_ID })
    ).resolves.toMatchObject({ ok: true });
    await updateAccountProfileAction(CONTEXT, { faithCommunityId: null });

    expect(backendMock.backendFetch.mock.calls.map(([, options]) => options.body)).toEqual([
      { faithCommunityId: COMMUNITY_ID },
      { faithCommunityId: null },
    ]);
  });

  it('rejects a profile picture id that is not a UUID', async () => {
    await expect(
      updateAccountProfileAction(CONTEXT, { profilePictureId: 'foto' })
    ).resolves.toMatchObject({
      ok: false,
      status: 422,
      fieldErrors: { profilePictureId: expect.any(String) },
    });
    expect(backendMock.backendFetch).not.toHaveBeenCalled();
  });

  it('expires the old username too when the username changes', async () => {
    mockBackend({
      'GET /account/profile': () => saved('ana_old'),
      'PATCH /account/profile': () => saved('ana_new'),
    });

    await updateAccountProfileAction(CONTEXT, { username: 'ana_new' });

    expect(cacheMock.updateTag.mock.calls).toEqual([['profile:ana_old'], ['profile:ana_new']]);
  });

  it('rejects an invalid username without touching the cache', async () => {
    const result = await updateAccountProfileAction(CONTEXT, { username: 'Ana Souza' });

    expect(result).toMatchObject({ ok: false, status: 422, message: 'Dados de perfil inválidos' });
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
    expect(cacheMock.refresh).not.toHaveBeenCalled();
  });

  it('reports a taken username and keeps the cache', async () => {
    mockBackend({
      'GET /account/profile': () => saved('ana'),
      'PATCH /account/profile': () => {
        throw backendError(422, {
          message: 'Validation failure',
          code: 'E_VALIDATION_ERROR',
          errors: [{ field: 'username', rule: 'database.unique', message: 'taken' }],
        });
      },
    });

    const result = await updateAccountProfileAction(CONTEXT, { username: 'usado' });

    expect(result).toMatchObject({ ok: false, status: 422 });
    expect(result.ok === false && result.fieldErrors).toHaveProperty('username');
    expect(cacheMock.refresh).not.toHaveBeenCalled();
  });
});
