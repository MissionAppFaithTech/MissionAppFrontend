import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  listActiveSessions,
  login,
  requestPasswordReset,
  resetPassword,
  terminateAllSessions,
  endSession,
} from './auth.service';
import {
  endAllSessionsAction,
  endSessionAction,
  loginAction,
  requestPasswordResetAction,
  resetPasswordAction,
} from '@/app/actions/auth';
import { ApiError } from '@/lib/api/client';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';

vi.mock('@/app/actions/auth', () => ({
  endAllSessionsAction: vi.fn(),
  endSessionAction: vi.fn(),
  loginAction: vi.fn(),
  logoutAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  resetPasswordAction: vi.fn(),
}));

describe('auth.service', () => {
  const validUserEmail = 'admin@missionapp.test';

  describe('login', () => {
    let envelopeHelper: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>> | null = null;

    beforeEach(async () => {
      vi.clearAllMocks();
      envelopeHelper = await mockEnvelopeKeyFetch();
    });

    afterEach(() => {
      envelopeHelper?.restore();
      envelopeHelper = null;
    });

    it('normalizes the e-mail, seals credentials into encryptedEnvelope and returns the user', async () => {
      vi.mocked(loginAction).mockResolvedValue({
        ok: true,
        data: { user: { id: '1', fullName: 'Admin Seed', email: null } as never },
      });

      const res = await login({ login: '  Admin@MissionApp.test ', password: 'Password123!' });

      expect(res.user.id).toBe('1');
      const sent = vi.mocked(loginAction).mock.calls[0][0] as Record<string, unknown>;
      expect(Object.keys(sent)).toEqual(['encryptedEnvelope']);
      expect(sent.login).toBeUndefined();
      expect(sent.password).toBeUndefined();

      const unsealed = await envelopeHelper!.unseal(String(sent.encryptedEnvelope), 'auth.login');
      expect(unsealed).toEqual({
        login: validUserEmail,
        password: 'Password123!',
      });
    });

    it('rejects invalid password or user with the pt-BR message', async () => {
      vi.mocked(loginAction).mockResolvedValue({
        ok: false,
        status: 400,
        message: 'E-mail ou senha inválidos',
        code: 'E_INVALID_CREDENTIALS',
      });

      const error = await login({ login: 'nobody@domain.com', password: 'wrong' }).catch(
        (e: unknown) => e
      );
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ message: 'E-mail ou senha inválidos', status: 400 });
    });
  });

  describe('password reset', () => {
    let envelopeHelper: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>> | null = null;

    beforeEach(async () => {
      vi.clearAllMocks();
      envelopeHelper = await mockEnvelopeKeyFetch();
    });

    afterEach(() => {
      envelopeHelper?.restore();
      envelopeHelper = null;
    });

    it('seals the e-mail and relays the answer of the API, which never tells if the account exists', async () => {
      vi.mocked(requestPasswordResetAction).mockResolvedValue({
        ok: true,
        data: { message: 'Se o e-mail existir, enviaremos um link.' },
      });

      await expect(requestPasswordReset({ login: '  Ana@Missao.org ' })).resolves.toEqual({
        message: 'Se o e-mail existir, enviaremos um link.',
      });
      const sent = vi.mocked(requestPasswordResetAction).mock.calls[0][0];
      expect(Object.keys(sent)).toEqual(['encryptedEnvelope']);
      await expect(
        envelopeHelper!.unseal(sent.encryptedEnvelope, 'auth.forgot_password')
      ).resolves.toEqual({ login: 'ana@missao.org' });
    });

    it('seals the token and the new password, and relays a refused link', async () => {
      vi.mocked(resetPasswordAction).mockResolvedValue({
        ok: false,
        status: 401,
        message: 'Link inválido ou expirado.',
        code: 'E_INVALID_PASSWORD_RESET_TOKEN',
      });

      await expect(
        resetPassword({
          token: 'server-token',
          password: 'Password1!',
          passwordConfirmation: 'Password1!',
        })
      ).rejects.toMatchObject({ status: 401, code: 'E_INVALID_PASSWORD_RESET_TOKEN' });
      const sent = vi.mocked(resetPasswordAction).mock.calls[0][0];
      expect(Object.keys(sent)).toEqual(['encryptedEnvelope']);
      await expect(
        envelopeHelper!.unseal(sent.encryptedEnvelope, 'auth.reset_password')
      ).resolves.toEqual({
        token: 'server-token',
        newPassword: 'Password1!',
        newPasswordConfirmation: 'Password1!',
      });
    });
  });

  describe('listActiveSessions', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('GETs /api/auth/sessions and unwraps the list', async () => {
      const sessions = [
        {
          id: 's-1',
          deviceType: 'web',
          deviceName: 'Chrome',
          ipAddress: '127.0.0.1',
          lastUsedAt: null,
          createdAt: '2026-01-01T00:00:00Z',
          current: true,
        },
      ];
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(JSON.stringify({ data: sessions }), { status: 200 }));

      await expect(listActiveSessions()).resolves.toEqual(sessions);
      expect(fetchSpy.mock.calls[0][0]).toBe('/api/auth/sessions');
      expect(fetchSpy.mock.calls[0][1]?.method).toBe('GET');
    });

    it('rejects with the fallback message on failure', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));

      await expect(listActiveSessions()).rejects.toMatchObject({
        status: 500,
        message: 'Não foi possível carregar as sessões',
      });
    });
  });

  describe('endSession', () => {
    it('ends the chosen session through the Server Action', async () => {
      vi.mocked(endSessionAction).mockResolvedValue({
        ok: true,
        data: { message: 'Sessão encerrada.' },
      });

      await expect(endSession('s-2')).resolves.toEqual({ message: 'Sessão encerrada.' });
      expect(endSessionAction).toHaveBeenCalledWith('s-2');
    });

    it('rejects with the action error', async () => {
      vi.mocked(endSessionAction).mockResolvedValue({
        ok: false,
        status: 404,
        message: 'Esta sessão já foi encerrada.',
      });

      await expect(endSession('s-2')).rejects.toMatchObject({
        status: 404,
        message: 'Esta sessão já foi encerrada.',
      });
    });
  });

  describe('terminateAllSessions', () => {
    it('terminates all sessions successfully', async () => {
      vi.mocked(endAllSessionsAction).mockResolvedValue({
        ok: true,
        data: { message: 'Todas as sessões foram encerradas.' },
      });

      await expect(terminateAllSessions()).resolves.toEqual({
        message: 'Todas as sessões foram encerradas.',
      });
    });

    it('throws error when termination fails', async () => {
      vi.mocked(endAllSessionsAction).mockResolvedValue({
        ok: false,
        status: 500,
        message: 'Erro ao revogar sessões',
      });

      await expect(terminateAllSessions()).rejects.toThrow('Erro ao revogar sessões');
    });
  });
});
