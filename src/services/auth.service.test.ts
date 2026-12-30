import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { login, requestPasswordReset, resetPassword, terminateAllSessions } from './auth.service';
import { requestPasswordResetAction, resetPasswordAction } from '@/app/actions/auth';
import { ApiError } from '@/lib/api/client';
import { callSigned } from '@/lib/api/signedCall';
import { enterSigned } from '@/lib/session/enter';
import { bindPageSession } from '@/lib/session/pageSession';
import { forgetBrowserKey } from '@/lib/signature/browserKeys';
import { mockEnvelopeKeyFetch } from '@/test/envelopeCryptoHelper';
import { authenticatedSession } from '@/test/session';

vi.mock('@/app/actions/auth', () => ({
  requestPasswordResetAction: vi.fn(),
  resetPasswordAction: vi.fn(),
}));
vi.mock('@/lib/session/enter', () => ({ enterSigned: vi.fn() }));
vi.mock('@/lib/api/signedCall', () => ({ callSigned: vi.fn() }));
vi.mock('@/lib/signature/browserKeys', () => ({ forgetBrowserKey: vi.fn() }));

describe('auth.service', () => {
  it('login normalizes the e-mail and enters with a signature', async () => {
    const user = { id: '1', fullName: 'Admin Seed', email: null } as never;
    vi.mocked(enterSigned).mockResolvedValue({ user });

    const onWait = vi.fn();
    await expect(
      login({ login: '  Admin@MissionApp.test ', password: 'Password123!' }, onWait)
    ).resolves.toEqual({ user });

    expect(enterSigned).toHaveBeenCalledExactlyOnceWith(
      {
        path: '/api/auth/login',
        purpose: 'auth.login',
        confidential: { login: 'admin@missionapp.test', password: 'Password123!' },
        fallbackMessage: expect.any(String),
      },
      { onWait }
    );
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

  describe('terminateAllSessions', () => {
    beforeEach(() => {
      vi.clearAllMocks();
      bindPageSession(Promise.resolve(authenticatedSession('MISSIONARY', 'ana')));
    });

    it('ends every session and forgets the key of this one', async () => {
      const answer = { message: 'Todas as sessões foram encerradas.' };
      vi.mocked(callSigned).mockResolvedValue(answer);
      await expect(terminateAllSessions()).resolves.toEqual(answer);
      expect(vi.mocked(callSigned).mock.calls[0][0]).toBe('/api/auth/end-sessions');
      expect(forgetBrowserKey).toHaveBeenCalledWith('key-of-ana');
    });

    it('keeps the key when the server refuses', async () => {
      vi.mocked(callSigned).mockRejectedValue(new ApiError('Erro ao revogar sessões', 500));
      await expect(terminateAllSessions()).rejects.toThrow('Erro ao revogar sessões');
      expect(forgetBrowserKey).not.toHaveBeenCalled();
    });
  });
});
