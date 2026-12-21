import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessAreaFor, accessDecision, canAccess, homePathForRole } from './rbac';

describe('homePathForRole', () => {
  it.each([
    ['MISSIONARY', '/profile'],
    ['SUPPORTER', '/profile/supporter'],
    ['ADMIN', '/admin'],
    [null, '/'],
    [undefined, '/'],
  ] as const)('%s → %s', (role, home) => {
    expect(homePathForRole(role)).toBe(home);
  });
});

describe('accessAreaFor', () => {
  it.each([
    // Public routes (RF 1.4): read-only for everyone.
    ['/', 'public'],
    ['/login', 'public'],
    ['/forgot-password', 'public'],
    ['/reset-password', 'public'],
    ['/select-role', 'public'],
    ['/register/missionaries', 'public'],
    ['/register/supporters', 'public'],
    ['/explore', 'public'],
    ['/user/samuel', 'public'],
    ['/campaign/1', 'public'],
    ['/bring-mission-app-to-your-church', 'public'],
    ['/missionary-council', 'public'],
    // Files from public/ the proxy matcher lets through (e.g. upper-case extensions).
    ['/logos/logo_light.PNG', 'public'],
    ['/landing-page/hero.JPG', 'public'],
    ['/icons/icon.SVG', 'public'],
    ['/images/a.JPEG', 'public'],
    // Role areas.
    ['/profile', 'missionary'],
    ['/profile/about/edit', 'missionary'],
    ['/profile/supporter', 'supporter'],
    ['/profile/supporter/missionaries', 'supporter'],
    ['/profile/supporterx', 'missionary'],
    ['/admin', 'admin'],
    ['/admin/denuncias', 'admin'],
    // Deny by default: anything not listed needs an account.
    ['/administracao', 'member'],
    ['/qualquer-coisa', 'member'],
    ['/explore/secret', 'member'],
    ['/login-admin', 'member'],
    ['/users/samuel', 'member'],
  ] as const)('%s → %s', (path, area) => {
    expect(accessAreaFor(path)).toBe(area);
  });
});

describe('canAccess', () => {
  it('opens public pages to everyone, visitors included', () => {
    expect(canAccess(null, 'public')).toBe(true);
    expect(canAccess('SUPPORTER', 'public')).toBe(true);
  });

  it('opens the member area to any logged-in role, never to a visitor', () => {
    expect(canAccess('MISSIONARY', 'member')).toBe(true);
    expect(canAccess('SUPPORTER', 'member')).toBe(true);
    expect(canAccess('ADMIN', 'member')).toBe(true);
    expect(canAccess(null, 'member')).toBe(false);
    expect(canAccess(undefined, 'member')).toBe(false);
  });

  it('opens each private area only to its role', () => {
    expect(canAccess('MISSIONARY', 'missionary')).toBe(true);
    expect(canAccess('SUPPORTER', 'supporter')).toBe(true);
    expect(canAccess('ADMIN', 'admin')).toBe(true);

    expect(canAccess('MISSIONARY', 'supporter')).toBe(false);
    expect(canAccess('MISSIONARY', 'admin')).toBe(false);
    expect(canAccess('SUPPORTER', 'missionary')).toBe(false);
    expect(canAccess('SUPPORTER', 'admin')).toBe(false);
    expect(canAccess('ADMIN', 'missionary')).toBe(false);
    expect(canAccess('ADMIN', 'supporter')).toBe(false);
    expect(canAccess(null, 'missionary')).toBe(false);
  });
});

describe('accessDecision', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('allows admin previews in development when explicitly enabled', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_ADMIN_UI_PREVIEW', 'true');

    expect(accessDecision(null, '/admin')).toEqual({ allow: true });
    expect(accessDecision('SUPPORTER', '/admin/denuncias')).toEqual({ allow: true });
    expect(accessDecision(null, '/profile')).toEqual({
      allow: false,
      redirectTo: '/login?next=%2Fprofile',
    });
    expect(accessDecision('MISSIONARY', '/profile/supporter')).toEqual({
      allow: false,
      redirectTo: '/profile',
    });
  });

  it.each([
    ['production', 'true'],
    ['test', 'true'],
    ['development', undefined],
    ['development', 'false'],
  ] as const)('keeps admin access restricted with NODE_ENV=%s and preview=%s', (env, flag) => {
    vi.stubEnv('NODE_ENV', env);
    vi.stubEnv('NEXT_PUBLIC_ADMIN_UI_PREVIEW', flag);

    expect(accessDecision(null, '/admin/denuncias', '?page=2')).toEqual({
      allow: false,
      redirectTo: '/login?next=%2Fadmin%2Fdenuncias%3Fpage%3D2',
    });
    expect(accessDecision('SUPPORTER', '/admin')).toEqual({
      allow: false,
      redirectTo: '/profile/supporter',
    });
    expect(accessDecision('ADMIN', '/admin')).toEqual({ allow: true });
  });

  it('allows a role inside its area and anyone on public pages', () => {
    expect(accessDecision('MISSIONARY', '/profile/about')).toEqual({ allow: true });
    expect(accessDecision(null, '/user/samuel')).toEqual({ allow: true });
  });

  it('sends visitors on an unlisted path to login and lets any logged-in role through', () => {
    expect(accessDecision(null, '/qualquer-coisa', '?a=1')).toEqual({
      allow: false,
      redirectTo: `/login?next=${encodeURIComponent('/qualquer-coisa?a=1')}`,
    });
    expect(accessDecision('SUPPORTER', '/qualquer-coisa')).toEqual({ allow: true });
    expect(accessDecision('ADMIN', '/qualquer-coisa')).toEqual({ allow: true });
  });

  it('sends visitors to login with just the path when there is no query', () => {
    expect(accessDecision(null, '/admin')).toEqual({
      allow: false,
      redirectTo: '/login?next=%2Fadmin',
    });
  });

  it('sends visitors to login, keeping the path and query in next', () => {
    expect(accessDecision(null, '/profile/about', '?tab=1')).toEqual({
      allow: false,
      redirectTo: `/login?next=${encodeURIComponent('/profile/about?tab=1')}`,
    });
  });

  it('sends a role outside its area to its own home', () => {
    expect(accessDecision('SUPPORTER', '/profile/financial-settings')).toEqual({
      allow: false,
      redirectTo: '/profile/supporter',
    });
    expect(accessDecision('MISSIONARY', '/profile/supporter')).toEqual({
      allow: false,
      redirectTo: '/profile',
    });
    expect(accessDecision('ADMIN', '/profile')).toEqual({ allow: false, redirectTo: '/admin' });
    expect(accessDecision('MISSIONARY', '/admin')).toEqual({
      allow: false,
      redirectTo: '/profile',
    });
  });
});
