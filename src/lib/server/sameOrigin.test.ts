import { describe, expect, it } from 'vitest';
import { isSameOrigin } from './sameOrigin';

const check = (headers: Record<string, string>) => isSameOrigin(new Headers(headers));

describe('isSameOrigin', () => {
  it.each([
    [{ host: 'site.test', origin: 'https://site.test' }],
    [{ host: 'localhost:3000', origin: 'http://localhost:3000' }],
    [{ host: 'site.test', origin: 'https://site.test', 'sec-fetch-site': 'same-origin' }],
    [{ host: '10.0.0.1', 'x-forwarded-host': 'site.test', origin: 'https://site.test' }],
    [{ host: '10.0.0.1', 'x-forwarded-host': 'site.test , inner', origin: 'https://site.test' }],
  ])('accepts a page of this site %j', (headers) => {
    expect(check(headers)).toBe(true);
  });

  it.each([
    [{ host: 'site.test' }],
    [{ origin: 'https://site.test' }],
    [{ host: 'site.test', origin: 'null' }],
    [{ host: 'site.test', origin: 'site.test' }],
    [{ host: 'site.test', origin: 'https://evil.test' }],
    [{ host: 'site.test', origin: 'https://site.test.evil.test' }],
    [{ host: 'site.test', origin: 'https://site.test:8443' }],
    [{ host: 'site.test', origin: 'https://site.test', 'sec-fetch-site': 'same-site' }],
    [{ host: 'site.test', origin: 'https://site.test', 'sec-fetch-site': 'cross-site' }],
    [{ host: 'site.test', 'x-forwarded-host': 'other.test', origin: 'https://site.test' }],
  ])('refuses %j', (headers) => {
    expect(check(headers)).toBe(false);
  });
});
