import { z } from 'zod';
import { isValidEmail } from '@/lib/masks';
import { validateStrongPassword } from '@/lib/passwordStrength';

/**
 * Account settings forms (RF 15.2, RF 15.5). The client validates with these
 * before calling the Server Actions, which validate again with the same rules.
 * Messages are shown under each field: keep them in pt-BR.
 */

/** The backend's password bounds (`#validators/shared/fields/password`). */
export const PASSWORD_MAX_LENGTH = 32;

/** What a supporter types to confirm the irreversible deletion (RF 15.5). */
export const ACCOUNT_DELETION_CONFIRMATION_WORD = 'EXCLUIR';

/**
 * RF 15.2.1: a new login e-mail, confirmed with the current password. When the
 * current e-mail is known, the new one must differ from it (case-insensitive).
 */
export function emailChangeSchema(currentEmail: string | undefined) {
  return z
    .object({
      email: z.string().trim(),
      currentPassword: z.string().max(128),
    })
    .superRefine(({ email, currentPassword }, ctx) => {
      if (!email) {
        ctx.addIssue({
          code: 'custom',
          path: ['email'],
          message: 'Informe o novo endereço de e-mail.',
        });
      } else if (email.length > 254 || !isValidEmail(email)) {
        ctx.addIssue({
          code: 'custom',
          path: ['email'],
          message: 'Informe um endereço de e-mail válido.',
        });
      } else if (currentEmail && email.toLowerCase() === currentEmail.toLowerCase()) {
        ctx.addIssue({
          code: 'custom',
          path: ['email'],
          message: 'O novo e-mail deve ser diferente do e-mail atual.',
        });
      }
      if (!currentPassword) {
        ctx.addIssue({
          code: 'custom',
          path: ['currentPassword'],
          message: 'A senha atual é obrigatória para confirmar a alteração.',
        });
      }
    });
}

export type EmailChangeInput = z.infer<ReturnType<typeof emailChangeSchema>>;

/** RF 15.2.2: current password, a strong new one (8–32) and its confirmation. */
export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().max(128),
    newPassword: z.string(),
    newPasswordConfirmation: z.string(),
  })
  .superRefine(({ currentPassword, newPassword, newPasswordConfirmation }, ctx) => {
    if (!currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['currentPassword'],
        message: 'Informe a senha atual.',
      });
    }

    if (!newPassword) {
      ctx.addIssue({ code: 'custom', path: ['newPassword'], message: 'Informe a nova senha.' });
    } else if (newPassword.length > PASSWORD_MAX_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: `A nova senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.`,
      });
    } else {
      const strength = validateStrongPassword(newPassword);
      if (strength !== true) {
        ctx.addIssue({ code: 'custom', path: ['newPassword'], message: strength });
      } else if (currentPassword && newPassword === currentPassword) {
        ctx.addIssue({
          code: 'custom',
          path: ['newPassword'],
          message: 'A nova senha deve ser diferente da senha atual.',
        });
      }
    }

    if (!newPasswordConfirmation) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPasswordConfirmation'],
        message: 'Confirme a nova senha.',
      });
    } else if (newPassword && newPassword !== newPasswordConfirmation) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPasswordConfirmation'],
        message: 'As senhas não coincidem.',
      });
    }
  });

export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;

/**
 * RF 15.5: closing the account asks for the current password; the supporter's
 * irreversible deletion also asks to type {@link ACCOUNT_DELETION_CONFIRMATION_WORD}.
 */
export function accountClosureSchema(role: 'missionary' | 'supporter') {
  return z
    .object({
      currentPassword: z.string().max(128),
      confirmation: z.string().optional(),
    })
    .superRefine(({ currentPassword, confirmation }, ctx) => {
      if (!currentPassword) {
        ctx.addIssue({
          code: 'custom',
          path: ['currentPassword'],
          message: 'Informe a senha atual para confirmar.',
        });
      }
      if (
        role === 'supporter' &&
        (confirmation ?? '').trim() !== ACCOUNT_DELETION_CONFIRMATION_WORD
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['confirmation'],
          message: `Digite ${ACCOUNT_DELETION_CONFIRMATION_WORD} para confirmar.`,
        });
      }
    });
}

/** The first message of each field of a failed parse, keyed by field name. */
export function firstErrors(result: { success: false; error: z.ZodError }): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}
