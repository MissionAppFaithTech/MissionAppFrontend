import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REPORTING_ENDPOINTS, contentPolicy } from './contentPolicy';

vi.mock('./preparedPages', () => ({
  preparedPages: () => ({ '/': { scripts: ["'sha256-script='"], styles: ["'sha256-style='"] } }),
}));

/** Hashes from `openssl dgst -sha256`, of styles that browsers found in the pages. */
const EMPTY = "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='";
const FOUND_IN_PAGES = [
  ['next/image', "'sha256-zlqnbDt84zf1iSefLU/ImC54isoprH/MRiVZGskwexk='"],
  ['a card', "'sha256-zxZmoMvYqT/dy0Lcspwutbk/EP3627YjswbaZH5n5ko='"],
  ['a button that can wait', "'sha256-BDgIqUOjni0WelhOfIRW4cmSnxZNAa0L9tCq85UnRac='"],
  ['tabs', "'sha256-f+E5XJ1NEAjrT+xKrOLeChw3VJkIjQWwj+/X/kcJwhA='"],
  ['a spinner', "'sha256-UCr8fyhe+B53RSEvKBqZ+xA/Yqn60FetjHo3FeReAz8='"],
  ['the country list', "'sha256-aqNNdDLnnrDOnTNdkJpYlAxKVJtLt9CtFLklmInuUAE='"],
] as const;

const rules = (policy: string) =>
  Object.fromEntries(
    policy.split('; ').map((rule) => {
      const [name, ...values] = rule.split(' ');
      return [name, values.join(' ')];
    })
  );
const same = {
  'default-src': "'none'",
  'script-src-attr': "'none'",
  'style-src-attr': expect.stringMatching(/^'unsafe-hashes'( 'sha256-[A-Za-z0-9+/]{43}=')+$/),
  'img-src': "'self' blob: data: https://media.test",
  'font-src': "'self'",
  'connect-src': "'self' https://media.test",
  'frame-src': 'https://www.youtube-nocookie.com https://player.vimeo.com',
  'manifest-src': "'self'",
  'form-action': "'self'",
  'base-uri': "'none'",
  'object-src': "'none'",
  'worker-src': "'none'",
  'frame-ancestors': "'none'",
  'require-trusted-types-for': "'script'",
  'trusted-types': 'nextjs default',
  'report-uri': '/api/security/reports',
  'report-to': 'ma-csp',
};

describe('contentPolicy', () => {
  beforeEach(() => vi.stubEnv('MEDIA_ORIGINS', ''));
  afterEach(() => vi.unstubAllEnvs());

  it('runs only what carries the code of the visit', () => {
    vi.stubEnv('MEDIA_ORIGINS', 'https://media.test');
    expect(rules(contentPolicy('/user/maria', 'abc'))).toEqual({
      ...same,
      'script-src': "'nonce-abc' 'strict-dynamic'",
      'style-src-elem': `'self' ${EMPTY} 'nonce-abc'`,
    });
  });

  it('runs only what the build knows on a page built in advance, without a code', () => {
    vi.stubEnv('MEDIA_ORIGINS', 'https://media.test');
    expect(rules(contentPolicy('/', 'abc'))).toEqual({
      ...same,
      'script-src': "'self' 'sha256-script='",
      'style-src-elem': `'self' ${EMPTY} 'sha256-style='`,
    });
  });

  it.each(FOUND_IN_PAGES)('allows the style of %s', (_name, hash) => {
    expect(rules(contentPolicy('/login', 'abc'))['style-src-attr']).toContain(hash);
  });

  it('checks only addresses in development, whose tools write scripts and styles of their own', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('MEDIA_ORIGINS', 'https://media.test');
    const {
      'default-src': _all,
      'script-src-attr': _handlers,
      'style-src-attr': _styles,
      'require-trusted-types-for': _text,
      'trusted-types': _filters,
      ...addresses
    } = same;
    expect(rules(contentPolicy('/', 'abc'))).toEqual(addresses);
    expect(rules(contentPolicy('/user/maria', 'abc'))).toEqual(addresses);
  });

  it('accepts several places for images, and plain HTTP on this computer', () => {
    vi.stubEnv('MEDIA_ORIGINS', '  https://a.test   http://127.0.0.1:9000 http://localhost:9000 ');
    expect(rules(contentPolicy('/login', 'abc'))['connect-src']).toBe(
      "'self' https://a.test http://127.0.0.1:9000 http://localhost:9000"
    );
  });

  it.each([
    'http://media.test',
    'https://media.test/',
    'https://media.test/pasta',
    'https://*.test',
    'media.test',
    'https:',
    "'unsafe-inline'",
    'https://media.test;',
  ])('refuses to start with the address %s', (address) => {
    vi.stubEnv('MEDIA_ORIGINS', address);
    expect(() => contentPolicy('/login', 'abc')).toThrow(/MEDIA_ORIGINS/);
  });

  it('refuses to start without the setting, since photos would fail without a reason', () => {
    vi.stubEnv('MEDIA_ORIGINS', undefined);
    expect(() => contentPolicy('/login', 'abc')).toThrow(/MEDIA_ORIGINS is missing/);
  });

  it('loads images only from the site when the setting is left empty on purpose', () => {
    vi.stubEnv('MEDIA_ORIGINS', '');
    expect(rules(contentPolicy('/login', 'abc'))['img-src']).toBe("'self' blob: data:");
  });

  it('names the place of the reports', () => {
    expect(REPORTING_ENDPOINTS).toBe('ma-csp="/api/security/reports"');
  });
});
