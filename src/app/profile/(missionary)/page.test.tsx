import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import ProfilePage from './page';
import ProfileAboutPage from './about/page';

const mockRedirect = vi.fn();
const mockPush = vi.fn();
vi.mock('next/navigation', async () => {
  const actual = await vi.importActual('next/navigation');
  return {
    ...actual,
    redirect: (url: string) => mockRedirect(url),
    usePathname: () => '/profile/about',
    useRouter: () => ({
      push: mockPush,
      replace: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

describe('Missionary Profile routes', () => {
  it('renders the missionary sobre page with every field to fill marked "A definir"', () => {
    render(<ProfileAboutPage />);

    expect(screen.getByRole('heading', { name: /^sobre$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /editar/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Biografia' })).toBeInTheDocument();
    expect(screen.getAllByText('A definir').length).toBeGreaterThan(0);
  });

  it('redirects root profile page to /profile/about', () => {
    mockRedirect.mockClear();
    ProfilePage();
    expect(mockRedirect).toHaveBeenCalledWith('/profile/about');
  });

  it('opens the "Sobre" editor from the edit button', async () => {
    const user = userEvent.setup();
    render(<ProfileAboutPage />);

    await user.click(screen.getByRole('button', { name: /editar/i }));

    expect(mockPush).toHaveBeenCalledWith('/profile/about/edit');
  });
});
