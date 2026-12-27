import { afterEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_COOKIE, browserHeaders, newBrowserId, readBrowserId } from './browserId';

const jar = (value?: string) => ({
  get: vi.fn((name: string) => (name === BROWSER_COOKIE && value ? { value } : undefined)),
});

describe('browser id', () => {
  it('creates an unguessable id that is different every time', () => {
    const first = newBrowserId();
    expect(first).toMatch(/^[\w-]{43}$/);
    expect(newBrowserId()).not.toBe(first);
  });

  it('reads back an id it created', () => {
    const id = newBrowserId();
    expect(readBrowserId(jar(id))).toBe(id);
  });

  it.each([undefined, '', 'curto', 'a'.repeat(44), 'a b'.repeat(20), '<script>'.repeat(6)])(
    'ignores a value it could not have created (%s)',
    (value) => {
      expect(readBrowserId(jar(value))).toBeUndefined();
      expect(browserHeaders(jar(value))).toEqual({});
    }
  );

  it('sends the id in the header agreed with the backend (ADR-0047)', () => {
    const id = newBrowserId();
    expect(browserHeaders(jar(id))).toEqual({ 'x-missionapp-browser-id': id });
  });
});

describe('cookie name', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['production', '__Host-ma-device', true],
    ['development', 'ma-device', false],
  ])('in %s is %s', async (env, name, secure) => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', env);
    const { BROWSER_COOKIE, browserCookieOptions } = await import('./browserId');

    expect(BROWSER_COOKIE).toBe(name);
    // `__Host-` is only accepted with these three.
    expect(browserCookieOptions).toMatchObject({ secure, path: '/', httpOnly: true });
    expect(browserCookieOptions).not.toHaveProperty('domain');
  });
});
