import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSiteUrl } from './site';

describe('getSiteUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the configured public origin without a trailing slash', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://missionapp.com.br/');
    vi.stubEnv('VERCEL_URL', 'missionapp-preview.vercel.app');

    expect(getSiteUrl()).toBe('https://missionapp.com.br');
  });

  it('falls back to the Vercel deployment URL over HTTPS', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    vi.stubEnv('VERCEL_URL', 'missionapp-preview.vercel.app/');

    expect(getSiteUrl()).toBe('https://missionapp-preview.vercel.app');
  });

  it('points to the local dev server when nothing is configured', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    vi.stubEnv('VERCEL_URL', '');

    expect(getSiteUrl()).toBe('http://localhost:3000');
  });
});
