import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import {
  accountClosureSchema,
  ACCOUNT_DELETION_CONFIRMATION_WORD,
  emailChangeSchema,
  firstErrors,
  passwordChangeSchema,
} from '@/schemas/accountSettings.schema';

const errorsOf = (result: { success: boolean; error?: unknown }) =>
  result.success ? {} : firstErrors(result as never);

describe('emailChangeSchema', () => {
  const schema = emailChangeSchema('atual@exemplo.com');

  it('accepts a different, valid e-mail with the current password and trims it', () => {
    const result = schema.safeParse({ email: '  novo@exemplo.com ', currentPassword: 'x' });
    expect(result).toEqual({
      success: true,
      data: { email: 'novo@exemplo.com', currentPassword: 'x' },
    });
  });

  it('asks for the new e-mail and the current password when both are empty', () => {
    expect(errorsOf(schema.safeParse({ email: '', currentPassword: '' }))).toEqual({
      email: 'Informe o novo endereço de e-mail.',
      currentPassword: 'A senha atual é obrigatória para confirmar a alteração.',
    });
  });

  it('rejects an address without a valid shape or longer than 254 characters', () => {
    const invalid = { email: 'Informe um endereço de e-mail válido.' };
    expect(errorsOf(schema.safeParse({ email: 'nao-e-email', currentPassword: 'x' }))).toEqual(
      invalid
    );
    expect(
      errorsOf(schema.safeParse({ email: `${'a'.repeat(245)}@missao.org`, currentPassword: 'x' }))
    ).toEqual(invalid);
  });

  it('rejects the current e-mail, whatever the case', () => {
    expect(
      errorsOf(schema.safeParse({ email: 'ATUAL@exemplo.com', currentPassword: 'x' }))
    ).toEqual({ email: 'O novo e-mail deve ser diferente do e-mail atual.' });
  });

  it('does not compare when the current e-mail is unknown', () => {
    const unknown = emailChangeSchema(undefined);
    expect(unknown.safeParse({ email: 'atual@exemplo.com', currentPassword: 'x' }).success).toBe(
      true
    );
  });
});

describe('passwordChangeSchema', () => {
  const valid = {
    currentPassword: 'Antiga@123',
    newPassword: 'Nova@Senha1',
    newPasswordConfirmation: 'Nova@Senha1',
  };

  it('accepts a strong new password that matches its confirmation', () => {
    expect(passwordChangeSchema.safeParse(valid).success).toBe(true);
  });

  it('asks for every field when all are empty', () => {
    expect(
      errorsOf(
        passwordChangeSchema.safeParse({
          currentPassword: '',
          newPassword: '',
          newPasswordConfirmation: '',
        })
      )
    ).toEqual({
      currentPassword: 'Informe a senha atual.',
      newPassword: 'Informe a nova senha.',
      newPasswordConfirmation: 'Confirme a nova senha.',
    });
  });

  it('caps the new password at 32 characters, like the backend', () => {
    const long = `Aa1!${'x'.repeat(29)}`;
    expect(
      errorsOf(
        passwordChangeSchema.safeParse({
          ...valid,
          newPassword: long,
          newPasswordConfirmation: long,
        })
      )
    ).toEqual({ newPassword: 'A nova senha deve ter no máximo 32 caracteres.' });
  });

  it('names the missing requirements of a weak password', () => {
    expect(
      errorsOf(
        passwordChangeSchema.safeParse({
          ...valid,
          newPassword: 'fraca',
          newPasswordConfirmation: 'fraca',
        })
      )
    ).toEqual({
      newPassword:
        'Senha fraca: inclua pelo menos 8 caracteres, uma letra maiúscula, um número, um caractere especial (!@#$…)',
    });
  });

  it('rejects a confirmation that differs', () => {
    expect(
      errorsOf(passwordChangeSchema.safeParse({ ...valid, newPasswordConfirmation: 'Outra@123' }))
    ).toEqual({ newPasswordConfirmation: 'As senhas não coincidem.' });
  });

  it('rejects reusing the current password as the new one', () => {
    expect(
      errorsOf(
        passwordChangeSchema.safeParse({
          ...valid,
          newPassword: valid.currentPassword,
          newPasswordConfirmation: valid.currentPassword,
        })
      )
    ).toEqual({ newPassword: 'A nova senha deve ser diferente da senha atual.' });
  });
});

describe('accountClosureSchema', () => {
  it('only needs the current password to deactivate a missionary account', () => {
    expect(accountClosureSchema('missionary').safeParse({ currentPassword: 'x' }).success).toBe(
      true
    );
  });

  it('asks for the current password', () => {
    expect(errorsOf(accountClosureSchema('missionary').safeParse({ currentPassword: '' }))).toEqual(
      { currentPassword: 'Informe a senha atual para confirmar.' }
    );
  });

  it('requires the supporter to type the confirmation word exactly', () => {
    expect(ACCOUNT_DELETION_CONFIRMATION_WORD).toBe('EXCLUIR');
    const schema = accountClosureSchema('supporter');
    expect(errorsOf(schema.safeParse({ currentPassword: 'x', confirmation: 'excluir' }))).toEqual({
      confirmation: 'Digite EXCLUIR para confirmar.',
    });
    expect(schema.safeParse({ currentPassword: 'x', confirmation: ' EXCLUIR ' }).success).toBe(
      true
    );
  });
});

describe('accountClosureSchema without a confirmation', () => {
  it('asks the supporter for the confirmation word when it is missing', () => {
    expect(errorsOf(accountClosureSchema('supporter').safeParse({ currentPassword: 'x' }))).toEqual(
      { confirmation: 'Digite EXCLUIR para confirmar.' }
    );
  });
});

describe('firstErrors', () => {
  it('keeps the first message per field and skips issues that are not about a field', () => {
    const schema = z
      .object({
        name: z
          .string()
          .min(3, 'Curto demais')
          .regex(/^[a-z]+$/, 'Só letras'),
      })
      .refine(() => false, 'Formulário inválido');

    const result = schema.safeParse({ name: '1' });
    if (result.success) throw new Error('expected a failed parse');

    expect(firstErrors(result)).toEqual({ name: 'Curto demais' });
  });
});
