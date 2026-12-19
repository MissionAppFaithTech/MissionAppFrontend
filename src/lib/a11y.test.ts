import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion, scrollToSection, scrollToTop } from './a11y';

function mockMatchMedia(matches: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  );
}

describe('scrollToSection', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    delete document.documentElement.dataset.a11yReduceMotion;
  });

  it('moves focus to the section and keeps it out of the Tab order', () => {
    mockMatchMedia(false);
    document.body.innerHTML = '<section id="faq"><h2>Perguntas</h2></section>';
    const section = document.getElementById('faq')!;
    section.scrollIntoView = vi.fn();

    expect(scrollToSection('faq')).toBe(true);

    expect(section).toHaveFocus();
    expect(section).toHaveAttribute('tabindex', '-1');
    expect(section.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('jumps without animation when the user asks for reduced motion', () => {
    mockMatchMedia(true);
    document.body.innerHTML = '<section id="faq"></section>';
    const section = document.getElementById('faq')!;
    section.scrollIntoView = vi.fn();

    scrollToSection(section);

    expect(section.scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('honors the in-app "Reduzir movimento" preference', () => {
    mockMatchMedia(false);
    document.documentElement.dataset.a11yReduceMotion = 'true';

    expect(prefersReducedMotion()).toBe(true);
  });

  it('keeps an existing tabindex and reports a missing target', () => {
    mockMatchMedia(false);
    document.body.innerHTML = '<button id="cta">Ir</button>';
    const button = document.getElementById('cta')!;
    button.scrollIntoView = vi.fn();

    scrollToSection(button);

    expect(button).not.toHaveAttribute('tabindex');
    expect(button).toHaveFocus();
    expect(scrollToSection('missing')).toBe(false);
  });
});

describe('scrollToTop', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('scrolls smoothly by default and jumps when motion is reduced', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    mockMatchMedia(false);
    scrollToTop();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });

    mockMatchMedia(true);
    scrollToTop();
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' });
  });
});

describe('prefersReducedMotion without a browser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers false during server rendering', () => {
    vi.stubGlobal('window', undefined);

    expect(prefersReducedMotion()).toBe(false);
  });
});
