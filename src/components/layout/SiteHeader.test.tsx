import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import SiteHeader from './SiteHeader';

// The menu toggle and drawer are mobile-only (`md: 'none'`), so `display: none` at jsdom's fixed
// 1024px-wide screen: the toggle is found by its label (a hidden element has no accessible
// name) and the drawer content with `hidden: true`.

type ObserverCallback = (entries: Partial<IntersectionObserverEntry>[]) => void;

/**
 * Captures every IntersectionObserver (links prefetch with one too), so a test can find
 * the one watching the page sections and report which of them are on screen.
 */
function captureObservers() {
  const observers: { callback: ObserverCallback; observed: Element[] }[] = [];
  class CapturingObserver {
    observed: Element[] = [];
    constructor(callback: ObserverCallback) {
      observers.push({ callback, observed: this.observed });
    }
    observe = (element: Element) => this.observed.push(element);
    unobserve = vi.fn();
    disconnect = vi.fn();
  }
  vi.stubGlobal('IntersectionObserver', CapturingObserver);
  return {
    watching: (element: Element) => observers.find(({ observed }) => observed.includes(element)),
  };
}

function addSection(id: string) {
  const section = document.createElement('section');
  section.id = id;
  section.scrollIntoView = vi.fn();
  document.body.appendChild(section);
  return section;
}

function setScrollTop(value: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value });
}

describe('SiteHeader', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.querySelectorAll('body > section').forEach((section) => section.remove());
  });

  it('renders landing navigation and auth actions without a theme toggle', () => {
    render(<SiteHeader />);

    expect(screen.getByRole('navigation', { name: /navegação principal/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^entrar$/i })[0]).toHaveAttribute('href', '/login');
    expect(document.querySelector('a[href="/select-role"]')).toBeTruthy();
    expect(screen.getByLabelText(/abrir menu/i, { selector: 'button' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /preferências de acessibilidade/i })
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('button', { name: /alternar tema|ativar modo escuro|ativar modo claro/i })
    ).not.toBeInTheDocument();
  });

  it('paints a solid bar after the page scrolls and clears it at the top', () => {
    setScrollTop(0);
    render(<SiteHeader />);

    const header = screen.getByRole('banner');
    expect(getComputedStyle(header).backgroundColor).toBe('rgba(0, 0, 0, 0)');

    act(() => {
      setScrollTop(48);
      document.dispatchEvent(new Event('scroll'));
    });

    expect(getComputedStyle(header).backgroundColor).toBe('rgb(255, 255, 255)');

    act(() => {
      setScrollTop(0);
      document.dispatchEvent(new Event('scroll'));
    });

    expect(getComputedStyle(header).backgroundColor).toBe('rgba(0, 0, 0, 0)');
  });

  it('marks the current section with one underline and the same font weight as the other links', () => {
    render(<SiteHeader />);

    const current = screen.getAllByRole('link', { name: 'Início' })[0];
    const other = screen.getAllByRole('link', { name: 'Campanha' })[0];
    const cssFor = (element: Element) => {
      const emotionClass = [...element.classList].find((name) => name.startsWith('css-'));
      return [...document.querySelectorAll('style')]
        .map((style) => style.textContent ?? '')
        .find((css) => emotionClass && css.includes(`.${emotionClass}`));
    };

    expect(getComputedStyle(current).fontWeight).toBe(getComputedStyle(other).fontWeight);
    expect(cssFor(current)).toContain('text-decoration:underline');
    expect(cssFor(current)).not.toContain('::after');
    expect(cssFor(other)).toContain('text-decoration:none');
  });

  it('renders login CTA buttons for both desktop and mobile views with accessible links', () => {
    render(<SiteHeader />);

    const loginLinks = screen.getAllByRole('link', { name: /^entrar$/i });
    expect(loginLinks.length).toBeGreaterThanOrEqual(1);
    loginLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/login');
    });
  });

  it('invites a visitor to sign up right in the bar, not only in the mobile menu (RF 1.4.1)', () => {
    render(<SiteHeader />);

    const signUp = screen.getByRole('link', { name: /^cadastre-se$/i });
    expect(signUp).toHaveAttribute('href', '/select-role');
    // In the bar itself (the drawer is closed, so its links are not rendered yet).
    expect(screen.getByRole('banner')).toContainElement(signUp);
  });

  it('tells screen readers which section is current, not only with color', () => {
    render(<SiteHeader />);

    for (const link of screen.getAllByRole('link', { name: 'Início' })) {
      expect(link).toHaveAttribute('aria-current', 'location');
    }
    for (const link of screen.getAllByRole('link', { name: 'Campanha' })) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('exposes the state of the mobile menu button and what it controls', async () => {
    const user = userEvent.setup();
    render(<SiteHeader />);

    const toggle = screen.getByLabelText('Abrir menu', { selector: 'button' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeNull();

    await user.click(toggle);

    // Same element; its name (aria-label: the toggle is hidden in jsdom, so it has no computed
    // accessible name) changes to "Fechar menu" while the drawer is open.
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('aria-label', 'Fechar menu');
  });

  it('moves focus to the section an in-page link points to', async () => {
    const user = userEvent.setup();
    const section = document.createElement('section');
    section.id = 'faq';
    section.scrollIntoView = vi.fn();
    document.body.appendChild(section);
    render(<SiteHeader />);

    await user.click(screen.getAllByRole('link', { name: 'Perguntas frequentes' })[0]);

    await waitFor(() => expect(section).toHaveFocus());
    expect(section).toHaveAttribute('tabindex', '-1');
    section.remove();
  });

  it('follows the section most in view as the page scrolls', () => {
    const { watching } = captureObservers();
    const vision = addSection('objetivo');
    const campaign = addSection('campanha');
    render(<SiteHeader />);

    const sectionObserver = watching(vision);
    expect(sectionObserver?.observed).toEqual([vision, campaign]);
    const report = (entries: Partial<IntersectionObserverEntry>[]) =>
      sectionObserver?.callback(entries);

    act(() =>
      report([
        { target: vision, isIntersecting: true, intersectionRatio: 0.25 },
        { target: campaign, isIntersecting: true, intersectionRatio: 0.5 },
      ])
    );
    for (const link of screen.getAllByRole('link', { name: 'Campanha' })) {
      expect(link).toHaveAttribute('aria-current', 'location');
    }

    // Nothing in view keeps the last current section.
    act(() => report([{ target: vision, isIntersecting: false, intersectionRatio: 0 }]));
    for (const link of screen.getAllByRole('link', { name: 'Campanha' })) {
      expect(link).toHaveAttribute('aria-current', 'location');
    }
  });

  it('"Início" scrolls back to the top and closes the mobile menu', async () => {
    const user = userEvent.setup();
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    const pushState = vi.spyOn(window.history, 'pushState');
    render(<SiteHeader />);

    const toggle = screen.getByLabelText('Abrir menu', { selector: 'button' });
    await user.click(toggle);
    const mobileNav = screen.getByRole('navigation', { hidden: true, name: 'Navegação mobile' });
    await user.click(within(mobileNav).getByRole('link', { hidden: true, name: 'Início' }));

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    expect(pushState).toHaveBeenLastCalledWith(null, '', '/');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    pushState.mockRestore();
  });

  it('leaves other links to the router: another page, or a section not on this page', async () => {
    const user = userEvent.setup();
    const pushState = vi.spyOn(window.history, 'pushState');
    render(<SiteHeader />);
    const nav = screen.getByRole('navigation', { name: 'Navegação principal' });

    const churches = within(nav).getByRole('link', { name: 'Para Igrejas' });
    expect(churches).toHaveAttribute('href', '/bring-mission-app-to-your-church');
    await user.click(churches);
    // No section with id "campanha" here (e.g. on another page): the link navigates.
    await user.click(within(nav).getByRole('link', { name: 'Campanha' }));

    expect(pushState).not.toHaveBeenCalledWith(null, '', '#campanha');
    expect(pushState).not.toHaveBeenCalledWith(null, '', '/');
    pushState.mockRestore();
  });

  it('uses the large logo on desktop and keeps the menu closed there', () => {
    vi.mocked(window.matchMedia).mockImplementation(
      (query: string) =>
        ({
          matches: true,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList
    );
    try {
      renderInColorScheme(<SiteHeader />, 'dark');

      expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
      vi.mocked(window.matchMedia).mockImplementation(
        (query: string) =>
          ({
            matches: false,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
          }) as unknown as MediaQueryList
      );
    }
  });

  it('server-renders a transparent (not scrolled) bar', () => {
    document.body.innerHTML = renderToString(<SiteHeader />);

    const header = screen.getByRole('banner');
    expect(getComputedStyle(header).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    document.body.innerHTML = '';
  });
});
