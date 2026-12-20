import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import VisitorBottomNav from './VisitorBottomNav';
import MobileNavigationBar from './MobileNavigationBar';

// The bar is mobile-only (`display: { md: 'none' }`) and jsdom applies media queries to its
// fixed 1024px-wide screen, so the bar is `display: none` there: its links are found with
// `hidden: true`, and the bar itself by its label (a hidden element has no accessible name).

let mockCurrentPathname = '/';

vi.mock('next/navigation', () => ({
  usePathname: () => mockCurrentPathname,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

describe('VisitorBottomNav and MobileNavigationBar components', () => {
  beforeEach(() => {
    mockCurrentPathname = '/';
  });

  describe('View 1: Usuário Não Registrado / Visitante (3 ícones minimalistas)', () => {
    it('renders 3 minimalist navigation links: Explorar, Navegar e Entrar', () => {
      render(<MobileNavigationBar isLoggedIn={false} searchHref="/explore" />);

      const links = screen.getAllByRole('link', { hidden: true });
      expect(links).toHaveLength(3);

      expect(screen.getByRole('link', { hidden: true, name: /explorar/i })).toHaveAttribute(
        'href',
        '/'
      );
      expect(screen.getByRole('link', { hidden: true, name: /navegar/i })).toHaveAttribute(
        'href',
        '/explore'
      );
      expect(screen.getByRole('link', { hidden: true, name: /entrar/i })).toHaveAttribute(
        'href',
        '/login'
      );
    });

    it('renders visitor navigation links through VisitorBottomNav component', () => {
      render(<VisitorBottomNav />);

      expect(screen.getByRole('link', { hidden: true, name: /explorar/i })).toHaveAttribute(
        'href',
        '/'
      );
      expect(screen.getByRole('link', { hidden: true, name: /pesquisar/i })).toHaveAttribute(
        'href',
        '/explore'
      );
      expect(screen.getByRole('link', { hidden: true, name: /entrar/i })).toHaveAttribute(
        'href',
        '/login'
      );
    });
  });

  describe('View 2: Missionário (4 ícones: Perfil, Navegar, Projeto, Feed)', () => {
    it('renders 4 missionary navigation items with Projeto button and without Explorar', () => {
      render(<MobileNavigationBar isLoggedIn={true} role="missionary" searchHref="/explore" />);

      const links = screen.getAllByRole('link', { hidden: true });
      expect(links).toHaveLength(4);

      expect(screen.getByRole('link', { hidden: true, name: /^perfil$/i })).toHaveAttribute(
        'href',
        '/profile'
      );
      expect(screen.getByRole('link', { hidden: true, name: /navegar/i })).toHaveAttribute(
        'href',
        '/explore'
      );
      expect(screen.getByRole('link', { hidden: true, name: /^projeto$/i })).toHaveAttribute(
        'href',
        '/profile/impact-projects'
      );
      expect(screen.getByRole('link', { hidden: true, name: /feed/i })).toHaveAttribute(
        'href',
        '/profile/posts'
      );
      expect(
        screen.queryByRole('link', { hidden: true, name: /explorar/i })
      ).not.toBeInTheDocument();
    });
  });

  describe('View 3: Usuário Comum / Apoiador (4 ícones: Feed, Navegar, Campanha, Meu Perfil)', () => {
    it('renders 4 supporter navigation items with Campanha button and without Explorar', () => {
      render(<MobileNavigationBar isLoggedIn={true} role="supporter" searchHref="/explore" />);

      const links = screen.getAllByRole('link', { hidden: true });
      expect(links).toHaveLength(4);

      expect(screen.getByRole('link', { hidden: true, name: /feed/i })).toHaveAttribute(
        'href',
        '/profile/supporter'
      );
      expect(screen.getByRole('link', { hidden: true, name: /navegar/i })).toHaveAttribute(
        'href',
        '/explore'
      );
      expect(screen.getByRole('link', { hidden: true, name: /campanha/i })).toHaveAttribute(
        'href',
        '/campaign/campanha-educacao-esperanca'
      );
      expect(screen.getByRole('link', { hidden: true, name: /meu perfil/i })).toHaveAttribute(
        'href',
        '/profile/supporter/edit-profile'
      );
      expect(
        screen.queryByRole('link', { hidden: true, name: /explorar/i })
      ).not.toBeInTheDocument();
    });

    it('allows custom campaignHref to lead to selected campaign', () => {
      render(
        <MobileNavigationBar
          viewMode="supporter"
          campaignHref="/campaign/campanha-esperanca-mocambique"
        />
      );
      expect(screen.getByRole('link', { hidden: true, name: /campanha/i })).toHaveAttribute(
        'href',
        '/campaign/campanha-esperanca-mocambique'
      );
    });
  });

  describe('Edit pages behavior (must be free of bottom nav bar)', () => {
    it('does not render bottom nav bar on missionary edit profile page', () => {
      mockCurrentPathname = '/profile/edit-profile';
      const { container } = render(<MobileNavigationBar viewMode="missionary" />);
      expect(container.firstChild).toBeNull();
    });

    it('does not render bottom nav bar on impact project edit page', () => {
      mockCurrentPathname = '/profile/impact-projects/edit';
      const { container } = render(<MobileNavigationBar viewMode="missionary" />);
      expect(container.firstChild).toBeNull();
    });

    it('does not render bottom nav bar on supporter edit profile page', () => {
      mockCurrentPathname = '/profile/supporter/edit-profile';
      const { container } = render(<MobileNavigationBar viewMode="supporter" />);
      expect(container.firstChild).toBeNull();
    });

    it('does not render bottom nav bar on missionary financial settings page (/profile/financial-settings)', () => {
      mockCurrentPathname = '/profile/financial-settings';
      const { container } = render(<MobileNavigationBar viewMode="missionary" />);
      expect(container.firstChild).toBeNull();
    });

    it('renders on edit pages if forceShow is explicitly true', () => {
      mockCurrentPathname = '/profile/edit-profile';
      render(<MobileNavigationBar viewMode="missionary" forceShow={true} />);
      expect(
        screen.getByLabelText(/navegação móvel do missionário/i, { selector: 'nav' })
      ).toBeInTheDocument();
    });
  });

  describe('Direct viewMode override prop', () => {
    it('allows explicitly setting viewMode to visitor, missionary or supporter', () => {
      const { rerender } = render(<MobileNavigationBar viewMode="visitor" />);
      expect(screen.getAllByRole('link', { hidden: true })).toHaveLength(3);

      rerender(<MobileNavigationBar viewMode="missionary" />);
      expect(screen.getAllByRole('link', { hidden: true })).toHaveLength(4);
      expect(screen.getByRole('link', { hidden: true, name: /^perfil$/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { hidden: true, name: /^projeto$/i })).toBeInTheDocument();

      rerender(<MobileNavigationBar viewMode="supporter" />);
      expect(screen.getAllByRole('link', { hidden: true })).toHaveLength(4);
      expect(screen.getByRole('link', { hidden: true, name: /campanha/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { hidden: true, name: /meu perfil/i })).toBeInTheDocument();
    });
  });
});
