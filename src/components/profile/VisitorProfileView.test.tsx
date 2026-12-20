import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import VisitorProfileView from './VisitorProfileView';
import { mockCampaign } from '@/mocks/campaign';
import { mockProfile, mockSavedPosts } from '@/mocks/profile';

describe('VisitorProfileView component', () => {
  it('renders profile card, guest CTA banner, and tabs including Sobre and Projetos', () => {
    render(<VisitorProfileView profile={mockProfile} posts={mockSavedPosts} />);

    // Profile summary card
    expect(screen.getByText(mockProfile.displayName)).toBeInTheDocument();

    // Guest CTA
    expect(screen.getByText(/crie sua conta para acompanhar/i)).toBeInTheDocument();

    // Tabs: Sobre, Projetos de Impacto, Postagens, Campanha
    expect(screen.getByRole('tab', { name: /sobre/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /projetos/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /postagens/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /campanha/i })).toBeInTheDocument();
  });

  it('switches between tabs on click and renders corresponding sections', async () => {
    const user = userEvent.setup();
    render(<VisitorProfileView profile={mockProfile} posts={mockSavedPosts} />);

    // Default tab is 'Sobre' which contains VisitorProfileAboutSection
    expect(screen.getByText(/resumo da história em missões/i)).toBeInTheDocument();

    // Switch to 'Projetos'
    const projetosTab = screen.getByRole('tab', { name: /projetos/i });
    await user.click(projetosTab);

    expect(
      screen.getByRole('heading', { name: /projeto social na favela do lixão/i })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /ofertar/i }).length).toBeGreaterThanOrEqual(2);

    // Switch to 'Postagens'
    const postagensTab = screen.getByRole('tab', { name: /postagens/i });
    await user.click(postagensTab);

    expect(screen.getByText(/veja todas as postagens e orações/i)).toBeInTheDocument();

    // Switch to 'Campanha'
    const campanhaTab = screen.getByRole('tab', { name: /campanha/i });
    await user.click(campanhaTab);

    expect(screen.getByRole('heading', { name: mockCampaign.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ofertar na campanha/i })).toBeInTheDocument();
  });

  it('labels only the tabs that still show example data', async () => {
    const user = userEvent.setup();
    render(<VisitorProfileView profile={{ ...mockProfile, statsAreExample: false }} />);

    expect(screen.queryByText('Dados de exemplo')).not.toBeInTheDocument();

    // The impact project is real (RF 9.3): its tab carries no example badge.
    await user.click(screen.getByRole('tab', { name: /projetos/i }));
    expect(screen.queryByText(/Dados de exemplo/)).not.toBeInTheDocument();

    for (const [tab, subject] of [
      [/postagens/i, 'postagens'],
      [/campanha/i, 'campanha'],
    ] as const) {
      await user.click(screen.getByRole('tab', { name: tab }));
      expect(
        screen.getByText(
          (_, element) =>
            Boolean(element?.classList.contains('MuiChip-label')) &&
            element?.textContent === `Dados de exemplo: ${subject} ainda não disponíveis`
        )
      ).toBeInTheDocument();
    }

    await user.click(screen.getByRole('tab', { name: /sobre/i }));
    expect(screen.queryByText('Dados de exemplo')).not.toBeInTheDocument();
  });
  it('opens DonationModal directly for anonymous visitors when clicking Ofertar (RF 1.4 / RF 12.2)', async () => {
    const user = userEvent.setup();
    render(<VisitorProfileView profile={mockProfile} posts={mockSavedPosts} />);

    const offerBtn = screen.getByRole('button', { name: /^ofertar$/i });
    expect(offerBtn).not.toHaveAttribute('href');

    await user.click(offerBtn);
    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
  });

  it('shows the empty campaign state when the missionary has no campaign', async () => {
    const user = userEvent.setup();
    render(<VisitorProfileView profile={mockProfile} posts={mockSavedPosts} campaign={null} />);

    await user.click(screen.getByRole('tab', { name: /campanha/i }));

    expect(screen.getByText(/nenhuma campanha ativa no momento/i)).toBeInTheDocument();
  });
});
