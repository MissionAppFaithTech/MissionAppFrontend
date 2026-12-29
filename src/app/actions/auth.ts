'use server';

import { cookies } from 'next/headers';
import { BackendApiError, backendFetch } from '@/lib/api/backend';
import { toBffError } from '@/lib/api/errors';
import { browserHeaders } from '@/lib/auth/browserId';
import { actionFailure, parseInput, type ActionResult } from '@/lib/server/action';
import { forgotPasswordInputSchema, resetPasswordInputSchema } from '@/schemas/actions.schema';

/** Password recovery (ADR-0006 & Zero-Trust BFF ADR-0046), for whoever has no session. */

const FORGOT_PASSWORD_SENT =
  'Se o e-mail estiver cadastrado, você receberá as instruções para redefinir a senha.';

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
