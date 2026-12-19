import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import SiteHeader from './SiteHeader';

function setScrollTop(value: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value });
}

describe('SiteHeader', () => {
  it('renders landing navigation and auth actions without a theme toggle', () => {
    render(<SiteHeader />);

    expect(screen.getByRole('navigation', { name: /navegação principal/i })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^entrar$/i })[0]).toHaveAttribute('href', '/login');
    expect(document.querySelector('a[href="/select-role"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: /abrir menu/i })).toBeInTheDocument();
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
    expect(header.getAttribute('style')).toContain('background-color: transparent');

    act(() => {
      setScrollTop(48);
      document.dispatchEvent(new Event('scroll'));
    });

    expect(header.getAttribute('style')).toContain(
      'background-color: var(--app-navbar-scrim, #ffffff)'
    );

    act(() => {
      setScrollTop(0);
      document.dispatchEvent(new Event('scroll'));
    });

    expect(header.getAttribute('style')).toContain('background-color: transparent');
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

    const toggle = screen.getByRole('button', { name: 'Abrir menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeNull();

    await user.click(toggle);

    // Same element; its name changes to "Fechar menu" while the drawer is open.
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Fechar menu');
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
});
