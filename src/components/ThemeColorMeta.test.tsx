import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { darkTokens, lightTokens } from '@/theme/theme';
import ThemeColorMeta from './ThemeColorMeta';

let resolvedTheme: string | undefined;
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme }) }));

function themeColorTags() {
  return [...document.head.querySelectorAll('meta[name="theme-color"]')];
}

describe('ThemeColorMeta', () => {
  beforeEach(() => {
    document.head.innerHTML = `
      <meta name="theme-color" media="(prefers-color-scheme: light)" content="initial-light" />
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content="initial-dark" />
    `;
  });

  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('paints the browser chrome with the dark canvas in both media variants', () => {
    resolvedTheme = 'dark';
    render(<ThemeColorMeta />);

    expect(themeColorTags().map((tag) => tag.getAttribute('content'))).toEqual([
      darkTokens.canvas,
      darkTokens.canvas,
    ]);
  });

  it('follows a switch back to the light theme without adding or removing tags', () => {
    resolvedTheme = 'dark';
    const { rerender } = render(<ThemeColorMeta />);

    resolvedTheme = 'light';
    rerender(<ThemeColorMeta />);

    const tags = themeColorTags();
    expect(tags).toHaveLength(2);
    expect(tags.map((tag) => tag.getAttribute('content'))).toEqual([
      lightTokens.canvas,
      lightTokens.canvas,
    ]);
  });

  it('leaves the server colors alone until the theme is resolved', () => {
    resolvedTheme = undefined;
    const { container } = render(<ThemeColorMeta />);

    expect(container).toBeEmptyDOMElement();
    expect(themeColorTags().map((tag) => tag.getAttribute('content'))).toEqual([
      'initial-light',
      'initial-dark',
    ]);
  });
});
