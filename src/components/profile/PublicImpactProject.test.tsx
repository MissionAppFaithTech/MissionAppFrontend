import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockProfile } from '@/mocks/profile';
import { authenticatedSession, renderWithSession } from '@/test/session';
import PublicImpactProject from './PublicImpactProject';

vi.mock('@/services/report.service', () => ({ submitReport: vi.fn() }));

const project = {
  id: '019a0000-0000-7000-8000-0000000000a1',
  title: 'Escola na comunidade',
  description: 'Construir uma escola para as crianças.',
  imageUrl: 'https://storage.test/cover.webp',
};

describe('PublicImpactProject', () => {
  it("shows the missionary's real project", async () => {
    await renderWithSession(<PublicImpactProject project={project} missionaryName="Samuel" />);
    expect(screen.getByRole('heading', { name: 'Escola na comunidade' })).toBeInTheDocument();
  });

  it('says so when the missionary has no project yet', async () => {
    await renderWithSession(<PublicImpactProject project={null} missionaryName="Samuel" />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'Nenhum projeto de impacto ainda' })
    ).toBeInTheDocument();
    expect(screen.getByText('Samuel ainda não publicou um projeto de impacto.')).toBeVisible();
  });

  it('opens "Ofertar" to an anonymous visitor too, with no login prompt', async () => {
    const user = userEvent.setup();
    await renderWithSession(<PublicImpactProject project={project} missionaryName="Samuel" />);

    await user.click(screen.getByRole('button', { name: /ofertar/i }));

    expect(await screen.findByRole('heading', { name: /ofertar na missão/i })).toBeVisible();
    expect(screen.queryByRole('dialog', { name: 'Entre para continuar' })).not.toBeInTheDocument();
  });

  it('passes the Pix and bank details on to the donation modal', async () => {
    const user = userEvent.setup();
    await renderWithSession(
      <PublicImpactProject
        project={project}
        missionaryName="Samuel"
        financialConfig={{
          ...mockProfile.financial!,
          pix: { enabled: true, keyType: 'email', key: 'pix@missao.test' },
        }}
      />,
      authenticatedSession('SUPPORTER')
    );

    await user.click(screen.getByRole('button', { name: /ofertar/i }));

    expect(await screen.findByText('pix@missao.test')).toBeVisible();
  });

  it('asks an anonymous visitor to log in before reporting the project', async () => {
    const user = userEvent.setup();
    await renderWithSession(<PublicImpactProject project={project} missionaryName="Samuel" />);

    await user.click(screen.getByRole('button', { name: 'Mais opções do projeto' }));
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(await screen.findByRole('dialog', { name: 'Entre para continuar' })).toHaveTextContent(
      'Para denunciar este projeto'
    );
  });
});
