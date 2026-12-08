import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import ReportKebabMenu from './ReportKebabMenu';

const session = vi.hoisted(() => ({ status: 'authenticated' }));
vi.mock('@/components/auth/SessionProvider', () => ({ useSession: () => session }));
beforeEach(() => {
  session.status = 'authenticated';
});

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

    expect(await screen.findByRole('dialog', { name: 'Denunciar' })).toBeInTheDocument();
  });

  it.each(['profile', 'project', 'post'] as const)(
    'blocks anonymous %s reports before opening the form',
    async (targetType) => {
      session.status = 'anonymous';
      const user = userEvent.setup();
      render(<ReportKebabMenu targetType={targetType} targetId="x" />);
      await user.click(screen.getByRole('button', { name: /mais opções/i }));
      await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));
      expect(
        await screen.findByRole('dialog', { name: 'Entre para participar' })
      ).toHaveTextContent('denunciar');
      expect(screen.queryByRole('dialog', { name: 'Denunciar' })).not.toBeInTheDocument();
      const { submitReport } = await import('@/services/report.service');
      expect(submitReport).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['profile', 'Mais opções do perfil'],
    ['project', 'Mais opções do projeto'],
  ] as const)('labels the %s kebab', (type, label) => {
    render(<ReportKebabMenu targetType={type} targetId="x" />);
    expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
  });
});
