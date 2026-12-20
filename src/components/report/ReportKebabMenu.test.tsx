import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { submitReport } from '@/services/report.service';
import { authenticatedSession, renderWithSession } from '@/test/session';
import ReportKebabMenu from './ReportKebabMenu';

const render = (ui: ReactElement) => renderWithSession(ui, authenticatedSession('SUPPORTER'));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
}));
vi.mock('@/services/report.service', () => ({ submitReport: vi.fn() }));

describe('ReportKebabMenu', () => {
  it('opens a menu with "Denunciar", which opens the report modal', async () => {
    const user = userEvent.setup();
    await render(<ReportKebabMenu targetType="post" targetId="p1" />);

    await user.click(screen.getByRole('button', { name: 'Mais opções da postagem' }));
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(await screen.findByRole('dialog', { name: 'Denunciar' })).toBeInTheDocument();
  });

  it('names the menu after its button and points the button at the list', async () => {
    const user = userEvent.setup();
    await render(<ReportKebabMenu targetType="post" targetId="p1" />);
    const button = screen.getByRole('button', { name: 'Mais opções da postagem' });

    await user.click(button);

    const menu = screen.getByRole('menu', { name: 'Mais opções da postagem' });
    expect(button).toHaveAttribute('aria-controls', menu.id);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it.each([
    ['profile', 'Mais opções do perfil'],
    ['project', 'Mais opções do projeto'],
  ] as const)('labels the %s kebab', async (type, label) => {
    await render(<ReportKebabMenu targetType={type} targetId="x" />);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });

  it('closes the menu with Escape and the report modal with its X', async () => {
    const user = userEvent.setup();
    await render(<ReportKebabMenu targetType="post" targetId="p1" sx={{ ml: 'auto' }} />);
    const button = screen.getByRole('button', { name: 'Mais opções da postagem' });

    await user.click(button);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(button).not.toHaveAttribute('aria-expanded');

    await user.click(button);
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));
    await user.click(await screen.findByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('applies a list of styles from the caller to the button', async () => {
    await render(<ReportKebabMenu targetType="profile" targetId="x" sx={[{ ml: 1 }, { mr: 2 }]} />);
    expect(screen.getByRole('button', { name: 'Mais opções do perfil' })).toHaveStyle({
      marginLeft: '8px',
      marginRight: '16px',
    });
  });

  it.each([
    ['profile', 'Mais opções do perfil', 'denunciar este perfil'],
    ['project', 'Mais opções do projeto', 'denunciar este projeto'],
    ['post', 'Mais opções da postagem', 'denunciar esta postagem'],
  ] as const)(
    'asks an anonymous visitor to log in before reporting a %s, never sending it',
    async (targetType, label, action) => {
      const user = userEvent.setup();
      await renderWithSession(<ReportKebabMenu targetType={targetType} targetId="x" />);
      const kebab = screen.getByRole('button', { name: label });

      await user.click(kebab);
      await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

      const dialog = await screen.findByRole('dialog', { name: 'Entre para continuar' });
      expect(dialog).toHaveTextContent(`Para ${action}, entre na sua conta`);
      expect(screen.queryByRole('dialog', { name: 'Denunciar' })).not.toBeInTheDocument();

      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(kebab).toHaveFocus());
      expect(submitReport).not.toHaveBeenCalled();
    }
  );

  it('does nothing when the menu closes without "Denunciar"', async () => {
    const user = userEvent.setup();
    await renderWithSession(<ReportKebabMenu targetType="post" targetId="p1" />);

    await user.click(screen.getByRole('button', { name: 'Mais opções da postagem' }));
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
