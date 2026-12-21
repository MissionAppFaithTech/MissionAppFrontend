import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  listActiveSessions,
  login,
  requestPasswordReset,
  getResetTokenStatus,
  resetPassword,
  terminateAllSessions,
  endSession,
} from './auth.service';
import { MOCK_RESET_TOKEN, MOCK_EXPIRED_RESET_TOKEN } from '@/mocks/auth';
import { endAllSessionsAction, endSessionAction, loginAction } from '@/app/actions/auth';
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

  describe('requestPasswordReset', () => {
    it('returns found: true for existing mock email', async () => {
      const res = await requestPasswordReset({ login: validUserEmail });
      expect(res.found).toBe(true);
      expect(res.resetPath).toBeDefined();
    });

    it('returns found: false for unknown email', async () => {
      const res = await requestPasswordReset({ login: 'nobody@example.com' });
      expect(res.found).toBe(false);
    });
  });

  describe('getResetTokenStatus', () => {
    it('returns invalid for null or empty token', () => {
      expect(getResetTokenStatus(null)).toBe('invalid');
      expect(getResetTokenStatus('')).toBe('invalid');
    });

    it('returns valid for MOCK_RESET_TOKEN', () => {
      expect(getResetTokenStatus(MOCK_RESET_TOKEN)).toBe('valid');
    });

    it('returns expired for MOCK_EXPIRED_RESET_TOKEN', () => {
      expect(getResetTokenStatus(MOCK_EXPIRED_RESET_TOKEN)).toBe('expired');
    });
  });

  describe('resetPassword', () => {
    it('successfully resets password with matching passwords and valid token', async () => {
      const res = await resetPassword({
        token: MOCK_RESET_TOKEN,
        password: 'NewStrongPass1!',
        passwordConfirmation: 'NewStrongPass1!',
      });
      expect(res.message).toContain('sucesso');
    });

    it('throws error when passwords do not match', async () => {
      await expect(
        resetPassword({
          token: MOCK_RESET_TOKEN,
          password: 'Password1!',
          passwordConfirmation: 'DifferentPassword2!',
        })
      ).rejects.toThrow('As senhas não coincidem');
    });

    it('throws error when token is expired', async () => {
      await expect(
        resetPassword({
          token: MOCK_EXPIRED_RESET_TOKEN,
          password: 'Password1!',
          passwordConfirmation: 'Password1!',
        })
      ).rejects.toThrow('Este link expirou');
    });

    it('throws error when the token is unknown', async () => {
      await expect(
        resetPassword({
          token: 'not-a-token',
          password: 'Password1!',
          passwordConfirmation: 'Password1!',
        })
      ).rejects.toThrow('Link inválido. Solicite uma nova redefinição de senha.');
    });
  });

  describe('with the real backend (mocks off)', () => {
    let envelopeHelper: Awaited<ReturnType<typeof mockEnvelopeKeyFetch>> | null = null;

    async function loadRealService() {
      vi.resetModules();
      vi.doMock('@/mocks/auth', async (importOriginal) => ({
        ...(await importOriginal<typeof import('@/mocks/auth')>()),
        USE_AUTH_MOCKS: false,
      }));
      const service = await import('./auth.service');
      const actions = await import('@/app/actions/auth');
      return { service, actions };
    }

    beforeEach(async () => {
      envelopeHelper = await mockEnvelopeKeyFetch();
    });

    afterEach(() => {
      envelopeHelper?.restore();
      envelopeHelper = null;
      vi.doUnmock('@/mocks/auth');
    });

    it('seals forgot-password email into encryptedEnvelope and relays backend message', async () => {
      const { service, actions } = await loadRealService();
      vi.mocked(actions.requestPasswordResetAction).mockResolvedValue({
        ok: true,
        data: { message: 'Se o e-mail existir, enviaremos um link.' },
      });

      await expect(service.requestPasswordReset({ login: '  Ana@Missao.org ' })).resolves.toEqual({
        found: true,
        message: 'Se o e-mail existir, enviaremos um link.',
      });
      const sent = vi.mocked(actions.requestPasswordResetAction).mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(Object.keys(sent)).toEqual(['encryptedEnvelope']);
      const unsealed = await envelopeHelper!.unseal(
        String(sent.encryptedEnvelope),
        'auth.forgot_password'
      );
      expect(unsealed).toEqual({ login: 'ana@missao.org' });
    });

    it('cannot judge a token on the client', async () => {
      const { service } = await loadRealService();

      expect(service.getResetTokenStatus('any-token')).toBe('unknown');
      expect(service.getResetTokenStatus(null)).toBe('invalid');
    });

    it('seals reset-password token and new password into encryptedEnvelope', async () => {
      const { service, actions } = await loadRealService();
      vi.mocked(actions.resetPasswordAction).mockResolvedValue({
        ok: false,
        status: 400,
        message: 'Link inválido ou expirado.',
      });
      const input = {
        token: 'server-token',
        password: 'Password1!',
        passwordConfirmation: 'Password1!',
      };

      await expect(service.resetPassword(input)).rejects.toMatchObject({
        status: 400,
        message: 'Link inválido ou expirado.',
      });
      const sent = vi.mocked(actions.resetPasswordAction).mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(Object.keys(sent)).toEqual(['encryptedEnvelope']);
      const unsealed = await envelopeHelper!.unseal(
        String(sent.encryptedEnvelope),
        'auth.reset_password'
      );
      expect(unsealed).toEqual({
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
