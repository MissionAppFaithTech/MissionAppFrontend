import { describe, expect, it } from 'vitest';
import { readReport } from './blockedContentReports';

const CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const report = (body: object = {}, agent = CHROME) =>
  readReport(
    {
      type: 'csp-violation',
      body: {
        documentURL: 'https://site.test/login',
        effectiveDirective: 'img-src',
        blockedURL: 'https://site.test/a.png',
        disposition: 'enforce',
        ...body,
      },
    },
    agent
  );

describe('readReport', () => {
  it.each([
    ['https://site.test/', '/'],
    ['https://site.test/login', '/login'],
    ['https://site.test/user/maria?pix=1#x', '/user'],
    ['https://site.test/maria-da-silva', 'other'],
    ['about:blank', 'other'],
    ['nada', 'other'],
  ])('keeps of the address %s only %s', (documentURL, page) => {
    expect(report({ documentURL })?.page).toBe(page);
  });

  it.each([
    ['inline', 'inline'],
    ['eval', 'eval'],
    ['trusted-types-sink', 'trusted-types'],
    ['my-trusted-types', 'other'],
    ['data', 'data'],
    ['blob:https://site.test/1', 'data'],
    ['https://site.test/data', 'our-site'],
    ['https://evil.example/x?pix=1', 'other-site'],
    ['', 'other'],
    [undefined, 'other'],
  ])('says of what was blocked, %s, only %s', (blockedURL, blocked) => {
    expect(report({ blockedURL })?.blocked).toBe(blocked);
  });

  it('cannot say whose it was without the address of the page', () => {
    expect(report({ documentURL: 'nada' })?.blocked).toBe('other');
  });

  it.each([
    ['img-src', 'img-src'],
    [' style-src-attr https://site.test', 'style-src-attr'],
    ['<img src=x>', 'other'],
    ['img-src<b>', 'other'],
    ['maria-da-silva', 'other'],
    ['', 'other'],
  ])('reads the rule %s as %s', (effectiveDirective, rule) => {
    expect(report({ effectiveDirective })?.rule).toBe(rule);
  });

  it.each([
    ['Mozilla/5.0 Gecko/20100101 Firefox/145.0', 'firefox'],
    [`${CHROME} Edg/143.0.0.0`, 'edge'],
    [CHROME, 'chrome'],
    ['Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/26.0 Safari/604.1', 'safari'],
    ['curl/8', 'other'],
  ])('recognizes the browser %s as %s', (agent, browser) => {
    expect(report({}, agent)?.browser).toBe(browser);
  });

  it.each([
    ['enforce', 'enforce'],
    ['report', 'report'],
    [undefined, 'report'],
  ])('reads the mode %s as %s', (disposition, mode) => {
    expect(report({ disposition })?.mode).toBe(mode);
  });

  it('reads the older format, with either name of the rule', () => {
    const older = (rule: object) => ({
      'csp-report': {
        'document-uri': 'https://site.test/login',
        'blocked-uri': 'inline',
        disposition: 'enforce',
        ...rule,
      },
    });
    const read = { page: '/login', blocked: 'inline', browser: 'chrome', mode: 'enforce' };
    expect(
      readReport(
        older({ 'effective-directive': 'script-src-elem', 'violated-directive': 'img-src' }),
        CHROME
      )
    ).toEqual({ ...read, rule: 'script-src-elem' });
    expect(readReport(older({ 'violated-directive': "style-src 'self'" }), CHROME)).toEqual({
      ...read,
      rule: 'style-src',
    });
  });

  it.each([
    [null],
    ['texto'],
    [{}],
    [{ type: 'deprecation', body: { documentURL: 'https://a.test' } }],
  ])('ignores what is not a report of this kind: %j', (other) =>
    expect(readReport(other, CHROME)).toBeNull()
  );
});
