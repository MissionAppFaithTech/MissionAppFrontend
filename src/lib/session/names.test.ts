import { afterEach, describe, expect, it, vi } from 'vitest';

describe('session cookie names', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['production', '__Host-', 'ma-proof-'],
    ['development', '', '__Host-ma-proof-'],
  ])('in %s start with "%s" and the others are not read', async (env, prefix, foreign) => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', env);
    const { cookiesOf, isSessionCookie } = await import('./names');
    const contextId = '0190a1b2-0000-7000-8000-000000000000';

    expect(cookiesOf(contextId)).toEqual([
      `${prefix}ma-proof-${contextId}`,
      `${prefix}ma-tokens-${contextId}-0`,
      `${prefix}ma-tokens-${contextId}-1`,
    ]);
    expect(isSessionCookie(`${foreign}${contextId}`)).toBe(false);
  });

  it('are read back exactly, and anything else is refused', async () => {
    const { parseSessionCookie, proofCookie, tokensCookie } = await import('./names');
    const contextId = '0190a1b2-0000-7000-8000-000000000000';

    expect(parseSessionCookie(proofCookie(contextId))).toEqual({ kind: 'proof', contextId });
    expect(parseSessionCookie(tokensCookie(contextId, 1))).toEqual({
      kind: 'tokens',
      contextId,
      slot: 1,
    });
    for (const malformed of [`x${contextId}`, `${contextId}x`, contextId.toUpperCase()]) {
      expect(parseSessionCookie(proofCookie(malformed))).toBeNull();
      expect(parseSessionCookie(tokensCookie(malformed, 0))).toBeNull();
    }
  });
});
