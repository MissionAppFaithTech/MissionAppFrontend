import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ReportKebabMenu from './ReportKebabMenu';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('@/services/report.service', () => ({ submitReport: vi.fn() }));

describe('ReportKebabMenu', () => {
  it('opens a menu with "Denunciar", which opens the report modal', async () => {
    const user = userEvent.setup();
    render(<ReportKebabMenu targetType="post" targetId="p1" />);

    await user.click(screen.getByRole('button', { name: 'Mais opções da postagem' }));
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(screen.getByRole('dialog', { name: 'Denunciar' })).toBeInTheDocument();
  });

  it('names the menu after its button and points the button at the list', async () => {
    const user = userEvent.setup();
    render(<ReportKebabMenu targetType="post" targetId="p1" />);
    const button = screen.getByRole('button', { name: 'Mais opções da postagem' });

    await user.click(button);

    const menu = screen.getByRole('menu', { name: 'Mais opções da postagem' });
    expect(button).toHaveAttribute('aria-controls', menu.id);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it.each([
    ['profile', 'Mais opções do perfil'],
    ['project', 'Mais opções do projeto'],
  ] as const)('labels the %s kebab', (type, label) => {
    render(<ReportKebabMenu targetType={type} targetId="x" />);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });

  it('closes the menu with Escape and the report modal with its X', async () => {
    const user = userEvent.setup();
    render(<ReportKebabMenu targetType="post" targetId="p1" sx={{ ml: 'auto' }} />);
    const button = screen.getByRole('button', { name: 'Mais opções da postagem' });

    await user.click(button);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).not.toHaveAttribute('aria-expanded');

    await user.click(button);
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('applies a list of styles from the caller to the button', () => {
    render(<ReportKebabMenu targetType="profile" targetId="x" sx={[{ ml: 1 }, { mr: 2 }]} />);
    expect(screen.getByRole('button', { name: 'Mais opções do perfil' })).toHaveStyle({
      marginLeft: '8px',
      marginRight: '16px',
    });
  });

  it('asks an anonymous visitor to log in instead of opening the report', async () => {
    const user = userEvent.setup();
    const onRequireAuth = vi.fn();
    render(<ReportKebabMenu targetType="project" targetId="p-1" onRequireAuth={onRequireAuth} />);

    await user.click(screen.getByRole('button', { name: 'Mais opções do projeto' }));
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(onRequireAuth).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
