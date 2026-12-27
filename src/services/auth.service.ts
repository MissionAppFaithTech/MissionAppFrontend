import type { AuthUser } from '@/lib/api/auth-response';
import {
  endAllSessionsAction,
  endSessionAction,
  loginAction,
  requestPasswordResetAction,
  resetPasswordAction,
} from '@/app/actions/auth';
import { callAction } from '@/lib/api/callAction';
import { bffRequest } from '@/lib/api/client';
import { callSealedAction } from '@/lib/crypto/sealedClient';

/** Validity of the link in the reset e-mail; same value as the backend. */
export const RESET_PASSWORD_TOKEN_TTL_MINUTES = 60;

export type LoginPayload = {
  login: string;
  password: string;
};

export async function login(data: LoginPayload): Promise<{ user: AuthUser }> {
  return callAction(() =>
    callSealedAction({
      purpose: 'auth.login',
      confidential: {
        login: data.login.trim().toLowerCase(),
        password: data.password,
      },
      action: loginAction,
    })
  );
}

/**
 * Asks for the reset link. The API answers the same for every address, so
 * nobody learns whether an account exists.
 */
export async function requestPasswordReset(data: { login: string }): Promise<{ message: string }> {
  return callAction(() =>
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
  return callAction(() =>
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
  return callAction(() => endAllSessionsAction());
}

/** Ends another device's session (the list never offers it for this one). */
export async function endSession(sessionId: string): Promise<{ message: string }> {
  return callAction(() => endSessionAction(sessionId));
}

export type ActiveSession = {
  id: string;
  deviceType: 'web' | 'mobile';
  /** Computer, phone or tablet, sent by the client at login (ADR-0007). */
  deviceKind: 'desktop' | 'mobile' | 'tablet' | 'unknown';
  deviceName: string | null;
  ipAddress: string | null;
  lastUsedAt: string | null;
  /** Issue date of the current refresh token (last rotation). */
  createdAt: string;
  /** When the session began (first login on this device). */
  startedAt: string;
  current: boolean;
};

export async function listActiveSessions(): Promise<ActiveSession[]> {
  const { data } = await bffRequest<{ data: ActiveSession[] }>('/api/auth/sessions', {
    fallbackMessage: 'Não foi possível carregar as sessões',
  });
  return data;
}
