import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProfileNavigation from '@/components/profile/ProfileNavigation';

const navigation = vi.hoisted(() => ({ pathname: '/profile/about' as string | null }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));

describe('ProfileNavigation', () => {
  beforeEach(() => {
    navigation.pathname = '/profile/about';
  });

  it('links the missionary sections and marks the current one', () => {
    navigation.pathname = '/profile/posts';
    render(<ProfileNavigation />);

    const tabs = screen.getByRole('tablist', { name: 'Seções do perfil' });
    expect(tabs).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(screen.getByRole('tab', { name: /projetos/i })).toHaveAttribute(
      'href',
      '/profile/impact-projects'
    );
    expect(screen.getByRole('tab', { selected: true })).toHaveAttribute('href', '/profile/posts');
  });

  it('shows the supporter sections on a supporter route', () => {
    navigation.pathname = '/profile/supporter/saved-posts';
    render(<ProfileNavigation />);

    expect(screen.getAllByRole('tab')).toHaveLength(2);
    expect(screen.getByRole('tab', { selected: true })).toHaveAttribute(
      'href',
      '/profile/supporter/saved-posts'
    );
  });

  it('shows the supporter sections when the role says so', () => {
    navigation.pathname = '/profile/supporter/missionaries';
    render(<ProfileNavigation role="supporter" />);

    expect(screen.getByRole('tab', { name: /seguindo/i })).toHaveAttribute('aria-selected', 'true');
  });

  it.each([
    ['a page that is not a section', '/profile/edit-profile'],
    ['an unknown path', null],
  ])('renders nothing on %s', (_, pathname) => {
    navigation.pathname = pathname;
    const { container } = render(<ProfileNavigation />);

    expect(container).toBeEmptyDOMElement();
  });
});
