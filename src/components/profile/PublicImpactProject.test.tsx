import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SessionProvider } from '@/components/auth/SessionProvider';
import { authenticatedSession, renderWithSession } from '@/test/session';
import PublicImpactProject from './PublicImpactProject';

const project = {
  id: '019a0000-0000-7000-8000-0000000000a1',
  title: 'Escola na comunidade',
  description: 'Construir uma escola para as crianças.',
  imageUrl: 'https://storage.test/cover.webp',
};

const props = { project, missionaryName: 'Samuel', username: 'samuel_m' } as const;

describe('PublicImpactProject', () => {
  it("shows the missionary's real project", async () => {
    await renderWithSession(<PublicImpactProject {...props} />);

    expect(screen.getByRole('heading', { name: 'Escola na comunidade' })).toBeInTheDocument();
    expect(screen.getByText('Construir uma escola para as crianças.')).toBeInTheDocument();
  });

  it('says so when the missionary has no project yet', async () => {
    await renderWithSession(<PublicImpactProject {...props} project={null} />);

    expect(
      screen.getByRole('heading', { name: 'Nenhum projeto de impacto ainda' })
    ).toBeInTheDocument();
    expect(screen.getByText(/Samuel ainda não publicou um projeto de impacto/)).toBeInTheDocument();
  });

  it('asks an anonymous visitor to log in to "Ofertar", coming back to the profile', async () => {
    const user = userEvent.setup();
    await renderWithSession(<PublicImpactProject {...props} />);

    await user.click(screen.getByRole('button', { name: /Ofertar/ }));

    expect(screen.getByRole('dialog', { name: 'Entre para continuar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      '/login?next=%2Fuser%2Fsamuel_m'
    );
  });

  it('lets a logged-in user give right away', async () => {
    const user = userEvent.setup();
    await renderWithSession(<PublicImpactProject {...props} />, authenticatedSession('SUPPORTER'));

    await user.click(screen.getByRole('button', { name: /Ofertar/ }));

    expect(screen.queryByRole('dialog', { name: 'Entre para continuar' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps the actions behind login while the session is still loading', async () => {
    const user = userEvent.setup();
    render(
      <SessionProvider session={new Promise<never>(() => {})}>
        <PublicImpactProject {...props} />
      </SessionProvider>
    );

    await user.click(screen.getByRole('button', { name: /Ofertar/ }));

    expect(screen.getByRole('dialog', { name: 'Entre para continuar' })).toBeInTheDocument();
  });
});
