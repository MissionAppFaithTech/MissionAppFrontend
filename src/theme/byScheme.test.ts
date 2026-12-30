import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { byScheme } from './byScheme';

/** What an element looks like in each scheme, as `globals.css` sets it. */
function inScheme(scheme: 'light' | 'dark', property: string, value: string): string {
  const root = document.documentElement;
  root.style.removeProperty(`--scheme-${scheme}`);
  root.style.setProperty(`--scheme-${scheme === 'light' ? 'dark' : 'light'}`, ' ');
  const element = document.body.appendChild(document.createElement('div'));
  element.style.setProperty(property, value);
  return getComputedStyle(element).getPropertyValue(property).trim();
}

beforeEach(() => document.documentElement.style.setProperty('--mui-palette-primary-main', 'navy'));
afterEach(() => {
  document.documentElement.removeAttribute('style');
  document.body.replaceChildren();
});

describe('byScheme', () => {
  it('lets the class of the page choose between two values', () => {
    const value = byScheme('rgb(1, 2, 3)', 'rgb(4, 5, 6)');
    expect(inScheme('light', 'color', value)).toBe('rgb(1, 2, 3)');
    expect(inScheme('dark', 'color', value)).toBe('rgb(4, 5, 6)');
  });

  it('understands the names of the palette, as `sx` does', () => {
    expect(byScheme('primary.main', 'divider')).toBe(
      'var(--scheme-light, var(--mui-palette-primary-main)) var(--scheme-dark, var(--mui-palette-divider))'
    );
    expect(byScheme('common.white', 'action2.borderSubtle')).toContain(
      'var(--mui-palette-action2-borderSubtle)'
    );
  });

  it('takes a name with any number of parts', () => {
    expect(byScheme('chart.series.first', 'none')).toContain(
      'var(--mui-palette-chart-series-first)'
    );
  });

  it('never changes a name that is only a part of the value', () => {
    for (const value of ['1px solid divider', 'divider 1px', 'url(logo.dark)']) {
      expect(byScheme(value, 'none')).toBe(
        `var(--scheme-light, ${value}) var(--scheme-dark, none)`
      );
    }
  });

  it('leaves what already is CSS as it is, shadows and borders included', () => {
    const shadow = '0 4px 20px rgba(13, 43, 92, 0.06)';
    expect(byScheme(shadow, 'none')).toBe(
      `var(--scheme-light, ${shadow}) var(--scheme-dark, none)`
    );
    expect(byScheme('var(--app-shadow-sm)', '#F8FAFC')).toBe(
      'var(--scheme-light, var(--app-shadow-sm)) var(--scheme-dark, #F8FAFC)'
    );
  });
});
