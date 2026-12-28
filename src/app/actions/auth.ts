'use server';

import { cookies } from 'next/headers';
import type { AuthUser } from '@/lib/api/auth-response';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import { browserHeaders } from '@/lib/auth/browserId';
import { actionFailure, parseInput, runWithSession, type ActionResult } from '@/lib/server/action';
import { readRequestSession } from '@/lib/server/requestSession';
import { endRemotely, forgetSession, openSessionWith } from '@/lib/server/sessionTokens';
import {
  forgotPasswordInputSchema,
  loginInputSchema,
  resetPasswordInputSchema,
} from '@/schemas/actions.schema';

/** Authentication mutations (ADR-0006 & Zero-Trust BFF ADR-0046). */

const FORGOT_PASSWORD_SENT =
  'Se o e-mail estiver cadastrado, você receberá as instruções para redefinir a senha.';

export async function loginAction(input: {
  encryptedEnvelope: string;
}): Promise<ActionResult<{ user: AuthUser }>> {
  const parsed = parseInput(loginInputSchema, input, 'Dados de login inválidos');
  if (!parsed.ok) return parsed;

  try {
    const { user } = await openSessionWith<{ user: AuthUser }>(
      '/auth/login',
      parsed.data,
      browserHeaders(await cookies())
    );
    return { ok: true, data: { user } };
  } catch (error) {
    return actionFailure(
      error,
      'Não foi possível conectar ao servidor de autenticação',
      'actions/login'
    );
  }
}

/**
 * Ends the page's session. This browser is always logged out, even when the API does not
 * confirm; another session, started in another tab, is left as it is.
 */
export async function logoutAction(
  contextId: string | null
): Promise<ActionResult<{ message: string }>> {
  const reading = await readRequestSession();
  if (reading.kind === 'session') {
    const { session } = reading;
    if (session.contextId !== contextId) {
      const changed = new BackendApiError('Context changed', 409, { code: 'E_CONTEXT_CHANGED' });
      return actionFailure(changed, 'Não foi possível sair', 'actions/logout');
    }
    await endRemotely(session);
  }
  if (contextId) await forgetSession(contextId);
  return { ok: true, data: { message: 'Você saiu da sua conta.' } };
}

export async function requestPasswordResetAction(input: {
  encryptedEnvelope: string;
}): Promise<ActionResult<{ message: string }>> {
  const parsed = parseInput(forgotPasswordInputSchema, input, 'Informe um e-mail válido');
  if (!parsed.ok) return parsed;

  try {
    const result = await backendFetch<{ message?: string } | null>('/auth/forgot-password', {
      method: 'POST',
      body: parsed.data,
      headers: browserHeaders(await cookies()),
    });
    return { ok: true, data: { message: result?.message ?? FORGOT_PASSWORD_SENT } };
  } catch (error) {
    if (error instanceof BackendApiError) {
      return actionFailure(error, 'Não foi possível enviar o link', 'actions/forgot-password');
    }
    // Backend unreachable: same generic answer, so the form never reveals accounts.
    console.error('[actions/forgot-password]', error);
    return { ok: true, data: { message: FORGOT_PASSWORD_SENT } };
  }
}

/** Backend field names → the reset form's field names. */
const RESET_FORM_FIELDS: Record<string, string> = {
  newPassword: 'password',
  newPasswordConfirmation: 'passwordConfirmation',
};

export async function resetPasswordAction(input: {
  encryptedEnvelope: string;
}): Promise<ActionResult<{ message: string }>> {
  const parsed = parseInput(
    resetPasswordInputSchema,
    input,
    'Dados inválidos para redefinição de senha'
  );
  if (!parsed.ok) return parsed;

  try {
    const result = await backendFetch<{ message?: string } | null>('/auth/reset-password', {
      method: 'PATCH',
      body: parsed.data,
      headers: browserHeaders(await cookies()),
    });
    return { ok: true, data: { message: result?.message ?? 'Senha redefinida com sucesso.' } };
  } catch (error) {
    if (error instanceof BackendApiError && error.status === 422) {
      const body = toBffError(error.status, error.body, 'Não foi possível redefinir a senha');
      const fieldErrors = Object.fromEntries(
        Object.entries(body.fieldErrors ?? {}).map(([field, message]) => [
          RESET_FORM_FIELDS[field] ?? field,
          message,
        ])
      );
      return { ok: false, status: 422, ...body, fieldErrors };
    }
    return actionFailure(error, 'Não foi possível redefinir a senha', 'actions/reset-password');
  }
}

/** Ends every session, including this one, so the auth cookies are cleared too. */
export async function endAllSessionsAction(
  contextId: string | null
): Promise<ActionResult<{ message: string }>> {
  return runWithSession(
    contextId,
    'actions/end-all-sessions',
    'Não foi possível encerrar as sessões',
    async (session) => {
      await backendFetch('/auth/sessions', { method: 'DELETE', session });
      await forgetSession(session.contextId);
      return { message: 'Todas as sessões foram encerradas.' };
    }
  );
}
