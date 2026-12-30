import type { AuthUser } from '@/lib/api/auth-response';
import { requestPasswordResetAction, resetPasswordAction } from '@/app/actions/auth';
import { callPublicAction } from '@/lib/api/callAction';
import { callSigned } from '@/lib/api/signedCall';
import { callSealedAction } from '@/lib/crypto/sealedClient';
import { enterSigned } from '@/lib/session/enter';
import { leaveOnPurpose, pageSession } from '@/lib/session/pageSession';
import { forgetBrowserKey } from '@/lib/signature/browserKeys';

/** Validity of the link in the reset e-mail; same value as the backend. */
export const RESET_PASSWORD_TOKEN_TTL_MINUTES = 60;

export type LoginPayload = {
  login: string;
  password: string;
};

/** @param onWait Another tab of this browser is signing in; its session will be used. */
export async function login(
  data: LoginPayload,
  onWait: () => void = () => {}
): Promise<{ user: Pick<AuthUser, 'role'> }> {
  return enterSigned(
    {
      path: '/api/auth/login',
      purpose: 'auth.login',
      confidential: { login: data.login.trim().toLowerCase(), password: data.password },
      fallbackMessage: 'Não foi possível conectar ao servidor de autenticação',
    },
    { onWait }
  );
}

/**
 * Asks for the reset link. The API answers the same for every address, so
 * nobody learns whether an account exists.
 */
export async function requestPasswordReset(data: { login: string }): Promise<{ message: string }> {
  return callPublicAction(() =>
    callSealedAction({
      purpose: 'auth.forgot_password',
      confidential: { login: data.login.trim().toLowerCase() },
      action: requestPasswordResetAction,
    })
  );
}

/** Saves the new password. Only the API can tell whether the link still works. */
export async function resetPassword(data: {
  token: string;
  password: string;
  passwordConfirmation: string;
}): Promise<{ message: string }> {
  return callPublicAction(() =>
    callSealedAction({
      purpose: 'auth.reset_password',
      confidential: {
        token: data.token,
        newPassword: data.password,
        newPasswordConfirmation: data.passwordConfirmation,
      },
      action: resetPasswordAction,
    })
  );
}

/** Ends every session, this one included: the caller sends the user to login. */
export async function terminateAllSessions(): Promise<{ message: string }> {
  const session = await pageSession();
  const answer = await leaveOnPurpose(() =>
    callSigned<{ message: string }>(
      '/api/auth/end-sessions',
      {},
      'Não foi possível encerrar as sessões'
    )
  );
  if (session) await forgetBrowserKey(session.browserKey);
  return answer;
}
