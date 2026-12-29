import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { config, proxy } from './proxy';
import { preparedPages } from '@/lib/security/preparedPages';
import { proofCookie, tokensCookie } from '@/lib/session/names';

vi.mock('@/lib/security/preparedPages', () => ({ preparedPages: vi.fn() }));

const CONTEXT = '0190a1b2-0000-7000-8000-000000000001';
const SIGNED_IN = `${proofCookie(CONTEXT)}=p; ${tokensCookie(CONTEXT, 0)}=t`;

function answer(path: string, cookie?: string) {
  return proxy(
    new NextRequest(new URL(path, 'http://localhost:3000'), { headers: cookie ? { cookie } : {} })
  );
}
const location = (path: string, cookie?: string) => answer(path, cookie).headers.get('location');

beforeEach(() => {
  vi.stubEnv('MEDIA_ORIGINS', '');
  vi.mocked(preparedPages).mockReturnValue({
    '/': { scripts: ["'sha256-aGVsbG8='"], styles: ["'sha256-c3R5bGU='"] },
  });
});
afterEach(() => vi.unstubAllEnvs());

describe('proxy navigation', () => {
  it('sends a visitor of a private page to login and back', () => {
    const response = answer('/profile/about/edit?tab=1');
    expect(response.status).toBe(307);
    const target = new URL(response.headers.get('location') ?? '');
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('next')).toBe('/profile/about/edit?tab=1');
  });

  it.each(['/admin', '/profile/supporter', '/qualquer-coisa'])('denies %s by default', (path) => {
    expect(new URL(location(path) ?? '').pathname).toBe('/login');
    expect(location(path, SIGNED_IN)).toBeNull();
  });

  it('is not fooled by cookies of other things, old sessions included', () => {
    expect(location('/profile', 'ma_browser_id=1; ma_access_token=a')).not.toBeNull();
  });

  it('never writes a cookie, whatever it finds', () => {
    for (const cookie of [undefined, SIGNED_IN, `${proofCookie(CONTEXT)}=broken`]) {
      for (const path of ['/profile', '/', '/api/posts']) {
        expect(answer(path, cookie).headers.get('set-cookie')).toBeNull();
      }
    }
  });

  it('lets a form of an open page reach its action, which explains that the session is over', () => {
    const submission = new NextRequest(new URL('/profile/settings', 'http://localhost:3000'), {
      method: 'POST',
      headers: { 'next-action': 'action-id' },
    });
    expect(proxy(submission).headers.get('location')).toBeNull();
  });

  it.each(['/', '/user/samuel', '/campaign/1', '/explore', '/api/account/profile'])(
    'leaves %s open',
    (path) => {
      expect(location(path)).toBeNull();
      expect(location(path, SIGNED_IN)).toBeNull();
    }
  );
});

/** The rules of a response, by name: `{ 'script-src': "'nonce-…'" }`. */
function rulesOf(response: Response) {
  const header = response.headers.get('content-security-policy') ?? '';
  return Object.fromEntries(
    header.split('; ').map((rule) => {
      const [name, ...sources] = rule.split(' ');
      return [name, sources.join(' ')];
    })
  );
}
const codeOf = (response: Response) =>
  /^'nonce-([A-Za-z0-9+/]{22}==)' 'strict-dynamic'$/.exec(rulesOf(response)['script-src'])?.[1];

describe('script rules', () => {
  it.each([
    ['a public page', '/user/samuel', undefined],
    ['a donation page', '/campaign/1', undefined],
    ['a private page', '/profile/about', SIGNED_IN],
  ])('gives %s a code that no other visit receives', (_page, path, cookie) => {
    const [first, second] = [codeOf(answer(path, cookie)), codeOf(answer(path, cookie))];
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
  });

  it('hands the page the same code, and never one that the visitor sent', () => {
    const response = proxy(
      new NextRequest(new URL('/explore', 'http://localhost:3000'), {
        headers: {
          'x-nonce': 'from-outside',
          'content-security-policy': "script-src 'nonce-from-outside'",
          'content-security-policy-report-only': "script-src 'nonce-from-outside'",
        },
      })
    );
    const forwarded = [...response.headers].filter(([name]) =>
      name.startsWith('x-middleware-request-')
    );
    expect(response.headers.get('x-middleware-request-x-nonce')).toBe(codeOf(response));
    expect(response.headers.get('x-middleware-request-content-security-policy')).toContain(
      `'nonce-${codeOf(response)}'`
    );
    expect(JSON.stringify(forwarded)).not.toContain('from-outside');
  });

  it('approves the scripts of a page prepared in advance by their fingerprints', () => {
    const rules = rulesOf(answer('/'));
    expect(rules['script-src']).toBe("'self' 'sha256-aGVsbG8='");
    expect(rules['style-src-elem']).toContain("'sha256-c3R5bGU='");
    expect(JSON.stringify(rules)).not.toContain('nonce');
  });

  it.each(['/', '/user/samuel'])('blocks everything that %s does not need', (path) => {
    const rules = rulesOf(answer(path));
    expect(rules).toMatchObject({
      'default-src': "'none'",
      'script-src-attr': "'none'",
      'object-src': "'none'",
      'base-uri': "'none'",
      'worker-src': "'none'",
      'frame-ancestors': "'none'",
      'form-action': "'self'",
      'connect-src': "'self'",
      'frame-src': 'https://www.youtube-nocookie.com https://player.vimeo.com',
      'require-trusted-types-for': "'script'",
    });
    expect(JSON.stringify(rules)).not.toMatch(/unsafe-(inline|eval)|\*|http:/);
  });

  it('lets the browser reach the storage of images, and only for images and uploads', () => {
    vi.stubEnv('MEDIA_ORIGINS', 'https://media.example.com https://upload.example.com');
    const rules = rulesOf(answer('/profile/posts', SIGNED_IN));
    expect(rules['img-src']).toBe(
      "'self' blob: data: https://media.example.com https://upload.example.com"
    );
    expect(rules['connect-src']).toBe(
      "'self' https://media.example.com https://upload.example.com"
    );
    expect(rules['script-src']).not.toContain('example.com');
  });

  it.each(['https://a.com; script-src *', 'https://a.com/path', '*', "'unsafe-inline'"])(
    'refuses to start with the storage address %s',
    (value) => {
      vi.stubEnv('MEDIA_ORIGINS', value);
      expect(() => answer('/explore')).toThrow('MEDIA_ORIGINS');
    }
  );

  it('sends no rules with data, which has no scripts to run', () => {
    expect(rulesOf(answer('/api/posts'))).toEqual({ '': '' });
  });
});

describe('proxy matcher', () => {
  const pattern = new RegExp(`^${config.matcher[0]}$`);

  it('runs on pages, Server Actions and BFF routes', () => {
    for (const path of ['/', '/profile/about', '/api/auth/session', '/user/samuel']) {
      expect(pattern.test(path)).toBe(true);
    }
  });

  it('skips static files and images', () => {
    for (const path of ['/_next/static/chunk.js', '/_next/image', '/favicon.ico', '/logo.png']) {
      expect(pattern.test(path)).toBe(false);
    }
  });
});
