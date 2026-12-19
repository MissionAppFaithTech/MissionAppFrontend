import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkUsernameAvailability } from './username.service';

describe('username.service', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns availability for a unique username', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { available: true, username: 'user_novo', suggestions: [] },
        }),
      })
    );

    const result = await checkUsernameAvailability('user_novo');
    expect(result).toEqual({ available: true, username: 'user_novo', suggestions: [] });
  });

  it('accepts an unwrapped backend payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ available: true, username: 'livre', suggestions: [] }),
      })
    );

    const result = await checkUsernameAvailability('livre');
    expect(result.available).toBe(true);
  });

  it('provides suggestions when username is taken', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            available: false,
            username: 'pedro',
            suggestions: ['pedro1', 'pedro_1', 'pedro2'],
          },
        }),
      })
    );

    const result = await checkUsernameAvailability('pedro');
    expect(result.available).toBe(false);
    expect(result.suggestions.length).toBeGreaterThan(0);
  });

  it('throws when the BFF returns an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ message: 'Nome de usuário inválido' }),
      })
    );

    await expect(checkUsernameAvailability('ab')).rejects.toThrow('Nome de usuário inválido');
  });

  it('uses a pt-BR message when the error body is not readable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => {
          throw new SyntaxError('not json');
        },
      })
    );

    await expect(checkUsernameAvailability('user_novo')).rejects.toThrow(
      'Não foi possível verificar o nome de usuário'
    );
  });

  it.each([
    ['an empty body', null],
    ['a body without the availability flag', { data: { username: 'user_novo' } }],
    ['a body without the username', { data: { available: true } }],
  ])('rejects %s as an unusable answer', async (_label, body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => body }));

    await expect(checkUsernameAvailability('user_novo')).rejects.toThrow(
      'Não foi possível verificar o nome de usuário'
    );
  });

  it('answers no suggestions when the backend sends something else', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: { available: false, username: 'pedro', suggestions: 'pedro1' },
        }),
      })
    );

    await expect(checkUsernameAvailability('pedro')).resolves.toEqual({
      available: false,
      username: 'pedro',
      suggestions: [],
    });
  });
});
