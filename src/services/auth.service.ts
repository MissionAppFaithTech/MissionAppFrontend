import type { AuthUser } from '@/lib/api/auth-response';
import {
  endAllSessionsAction,
  loginAction,
  requestPasswordResetAction,
  resetPasswordAction,
} from '@/app/actions/auth';
import { callAction, callPublicAction } from '@/lib/api/callAction';
import { leaveOnPurpose } from '@/lib/session/pageSession';
import { supportsAuthLock, withAuthLock } from '@/lib/session/renewSession';
import { callSealedAction } from '@/lib/crypto/sealedClient';

/** No tab renews, enters or leaves while another one does (ADR-0010). */
async function exclusively<T>(task: () => Promise<T>): Promise<T> {
  return supportsAuthLock() ? withAuthLock(task) : task();
}

/** Validity of the link in the reset e-mail; same value as the backend. */
export const RESET_PASSWORD_TOKEN_TTL_MINUTES = 60;

export type LoginPayload = {
  login: string;
  password: string;
};

export async function login(data: LoginPayload): Promise<{ user: AuthUser }> {
  return exclusively(() =>
    callPublicAction(() =>
      callSealedAction({
        purpose: 'auth.login',
        confidential: {
          login: data.login.trim().toLowerCase(),
          password: data.password,
        },
        action: loginAction,
      })
    )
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
  return leaveOnPurpose(() => callAction((contextId) => endAllSessionsAction(contextId)));
}
