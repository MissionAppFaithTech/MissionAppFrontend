import { describe, expect, it } from 'vitest';
import { homePathForRole, postLoginPath, safeNextPath } from './redirect';

describe('safeNextPath', () => {
  it.each([
    ['/profile/about', '/profile/about'],
    ['/profile?tab=1', '/profile?tab=1'],
    [null, null],
    ['', null],
    ['https://evil.example.com', null],
    ['//evil.example.com', null],
    ['/\\evil.example.com', null],
    ['profile', null],
    ['/\t/evil.example.com', null],
    ['/%0A/evil', '/%0A/evil'],
    ['/\n/evil.example.com', null],
  ])('%s → %s', (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe('postLoginPath', () => {
  it('uses the role home when there is no next path', () => {
    expect(homePathForRole('MISSIONARY')).toBe('/profile');
    expect(homePathForRole('SUPPORTER')).toBe('/profile/supporter');
    expect(postLoginPath('MISSIONARY', null)).toBe('/profile');
  });

  it('keeps next inside the role area', () => {
    expect(postLoginPath('MISSIONARY', '/profile/about/edit')).toBe('/profile/about/edit');
    expect(postLoginPath('SUPPORTER', '/profile/supporter/missionaries')).toBe(
      '/profile/supporter/missionaries'
    );
    expect(postLoginPath('SUPPORTER', '/user/samuel')).toBe('/user/samuel');
    expect(postLoginPath('SUPPORTER', '/qualquer-coisa')).toBe('/qualquer-coisa');
  });

  it('lets any role return to public pages outside /profile', () => {
    expect(postLoginPath('SUPPORTER', '/campaign/1')).toBe('/campaign/1');
    expect(postLoginPath('MISSIONARY', '/campaign/1')).toBe('/campaign/1');
  });

  it('does not send a user into the other role area', () => {
    expect(postLoginPath('SUPPORTER', '/profile/edit-profile')).toBe('/profile/supporter');
    expect(postLoginPath('MISSIONARY', '/profile/supporter')).toBe('/profile');
  });

  it('applies the RBAC areas to admins and to visitors', () => {
    expect(postLoginPath('ADMIN', null)).toBe('/admin');
    expect(postLoginPath('ADMIN', '/profile/about')).toBe('/admin');
    expect(postLoginPath('MISSIONARY', '/admin')).toBe('/profile');
    expect(postLoginPath('ADMIN', '/campaign/1')).toBe('/campaign/1');
  });

  it('checks the path without its query string', () => {
    expect(postLoginPath('SUPPORTER', '/profile/supporter?tab=salvos')).toBe(
      '/profile/supporter?tab=salvos'
    );
    expect(postLoginPath('SUPPORTER', '/profile?next=/profile/supporter')).toBe(
      '/profile/supporter'
    );
  });
});
