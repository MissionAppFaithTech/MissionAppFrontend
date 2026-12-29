import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoginPageContent from './LoginPageContent';

vi.mock('next/navigation', async () => {
  const actual = await vi.importActual<typeof import('next/navigation')>('next/navigation');
  return {
    ...actual,
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
    usePathname: () => '/login',
    useSearchParams: () => new URLSearchParams('role=missionario'),
  };
});

describe('LoginPageContent', () => {
  it('starts the heading outline at the h1, with the chosen role as plain text', () => {
    render(<LoginPageContent />);

    const headings = screen.getAllByRole('heading');
    expect(headings[0]).toHaveAccessibleName('Acesse sua conta');
    expect(headings[0].tagName).toBe('H1');
    expect(screen.getByText('Entrar como Missionário').tagName).toBe('P');
  });
});
