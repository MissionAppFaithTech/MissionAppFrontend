import { describe, expect, it, vi } from 'vitest';
import { installTextPolicy } from './trustedScripts';

function rulesInstalled() {
  const createPolicy = vi.fn();
  installTextPolicy({ trustedTypes: { createPolicy } });
  expect(createPolicy).toHaveBeenCalledTimes(1);
  return createPolicy.mock.calls[0]![1] as {
    createScriptURL: (address: string) => string;
    createHTML: (text: string) => string;
  };
}

describe('addresses that may become a script', () => {
  it.each(['/_next/static/chunks/a.js', 'http://localhost:3000/_next/static/chunks/a.js'])(
    'accepts our file %s',
    (address) => expect(rulesInstalled().createScriptURL(address)).toBe(address)
  );

  it.each([
    'https://evil.example/_next/static/a.js',
    '//evil.example/_next/static/a.js',
    '/_next/static/../../api/posts',
    '/_next/image?url=x',
    'data:text/javascript,alert(1)',
    'blob:http://localhost:3000/1',
  ])('refuses %s', (address) =>
    expect(() => rulesInstalled().createScriptURL(address)).toThrow(TypeError)
  );

  it.each(['<script></script>', '[{"name":"\\u003cscript>"}]', 'texto'])(
    'accepts %s, which cannot create an element with content',
    (text) => expect(rulesInstalled().createHTML(text)).toBe(text)
  );

  it.each(['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', 'a < b', '</script>'])(
    'refuses the markup %s',
    (text) => expect(() => rulesInstalled().createHTML(text)).toThrow(TypeError)
  );

  it('never accepts code written as text', () => {
    expect(Object.keys(rulesInstalled()).sort()).toEqual(['createHTML', 'createScriptURL']);
  });

  it('does nothing in a browser without the feature', () => {
    expect(() => installTextPolicy({})).not.toThrow();
  });
});
