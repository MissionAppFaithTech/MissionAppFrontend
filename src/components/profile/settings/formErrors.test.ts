import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { errorsFromApi, focusFirstError } from './formErrors';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('errorsFromApi', () => {
  const fields = { email: 'email', currentPassword: 'currentPassword' } as const;

  it('maps the known API fields onto the form fields', () => {
    const error = new ApiError('Revise', 422, {
      email: 'Este e-mail já está em uso.',
      unknown: 'Ignorado',
    });
    expect(errorsFromApi(error, fields, 'Falhou')).toEqual({
      email: 'Este e-mail já está em uso.',
    });
  });

  it('falls back to one form message when no known field came back', () => {
    expect(errorsFromApi(new ApiError('Servidor indisponível.', 502), fields, 'Falhou')).toEqual({
      form: 'Servidor indisponível.',
    });
    expect(errorsFromApi('boom', fields, 'Falhou')).toEqual({ form: 'Falhou' });
    expect(errorsFromApi(new Error(''), fields, 'Falhou')).toEqual({ form: 'Falhou' });
  });
});

describe('focusFirstError', () => {
  it('focuses the first invalid field in page order', () => {
    document.body.innerHTML = '<input id="a" /><input id="b" />';
    focusFirstError({ second: 'erro' }, [
      ['first', 'a'],
      ['second', 'b'],
    ]);
    expect(document.activeElement?.id).toBe('b');
  });

  it('leaves the focus alone when nothing is invalid', () => {
    document.body.innerHTML = '<input id="a" />';
    focusFirstError({}, [['first', 'a']]);
    expect(document.activeElement).toBe(document.body);
  });
});
