import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { config, proxy } from './proxy';
import { proofCookie, tokensCookie } from '@/lib/session/names';

const CONTEXT = '0190a1b2-0000-7000-8000-000000000001';
const SIGNED_IN = `${proofCookie(CONTEXT)}=p; ${tokensCookie(CONTEXT, 0)}=t`;

function answer(path: string, cookie?: string) {
  return proxy(
    new NextRequest(new URL(path, 'http://localhost:3000'), { headers: cookie ? { cookie } : {} })
  );
}
const location = (path: string, cookie?: string) => answer(path, cookie).headers.get('location');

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
