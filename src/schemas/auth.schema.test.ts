import { describe, expect, it } from 'vitest';
import { forgotPasswordSchema, loginSchema, resetPasswordSchema } from './auth.schema';

function firstMessage(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  return result.success ? undefined : result.error?.issues[0]?.message;
}

describe('loginSchema', () => {
  it('needs an e-mail and a password', () => {
    expect(loginSchema.safeParse({ email: 'ana@missao.org', password: 'x' }).success).toBe(true);
    expect(firstMessage(loginSchema.safeParse({ email: 'ana@missao.org', password: '' }))).toBe(
      'Informe sua senha'
    );
  });
});

describe('forgotPasswordSchema', () => {
  it.each(['ana@missao.org', ' Ana_Souza ', 'abc', 'a'.repeat(32)])('accepts "%s"', (login) => {
    expect(forgotPasswordSchema.safeParse({ login }).success).toBe(true);
  });

  it('asks for the login when it is empty', () => {
    expect(firstMessage(forgotPasswordSchema.safeParse({ login: '' }))).toBe(
      'Informe seu e-mail ou nome de usuário'
    );
  });

  it.each([
    ['too short', 'ab'],
    ['too long', 'a'.repeat(33)],
    ['with invalid characters', 'ana.souza'],
  ])('rejects a username %s', (_label, login) => {
    expect(firstMessage(forgotPasswordSchema.safeParse({ login }))).toBe(
      'Informe um e-mail válido ou um nome de usuário (3 a 32 caracteres)'
    );
  });
});

describe('resetPasswordSchema', () => {
  it('accepts a strong password confirmed twice', () => {
    expect(
      resetPasswordSchema.safeParse({ password: 'Senha@Forte1', confirmPassword: 'Senha@Forte1' })
        .success
    ).toBe(true);
  });

  it('rejects a weak password', () => {
    expect(
      firstMessage(resetPasswordSchema.safeParse({ password: 'fraca', confirmPassword: 'fraca' }))
    ).toBe('A senha deve ter no mínimo 8 caracteres com letras maiúsculas, números e símbolos');
  });

  it('points the mismatch at the confirmation field', () => {
    const result = resetPasswordSchema.safeParse({
      password: 'Senha@Forte1',
      confirmPassword: 'Senha@Forte2',
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ path: ['confirmPassword'], message: 'As senhas não coincidem' }),
    ]);
  });
});
