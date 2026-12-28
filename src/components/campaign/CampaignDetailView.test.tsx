import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CampaignDetailView from './CampaignDetailView';
import { mockCampaign } from '@/mocks/campaign';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { renderInColorScheme } from '@/test/colorScheme';
import type { CampaignData } from '@/types/campaign';

describe('CampaignDetailView component', () => {
  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
  });

  it('renders campaign hero title, subtitle, dates, and full description', () => {
    render(<CampaignDetailView campaign={mockCampaign} />);

    // Title & subtitle
    expect(screen.getByRole('heading', { level: 1, name: mockCampaign.title })).toBeInTheDocument();
    expect(screen.getByText(mockCampaign.subtitle)).toBeInTheDocument();

    // Official church day
    expect(
      screen.getAllByText(new RegExp(mockCampaign.churchDay, 'i')).length
    ).toBeGreaterThanOrEqual(1);

    // Associated impact projects
    expect(
      screen.getByRole('heading', { name: /projetos de impacto vinculados/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Projeto social na favela do Lixão')).toBeInTheDocument();
  });

  it('offers no donation, neither to the campaign nor to its projects', () => {
    render(<CampaignDetailView campaign={mockCampaign} />);

    expect(screen.queryByRole('button', { name: /ofertar/i })).not.toBeInTheDocument();
    // The project still leads to its missionary, whose profile has the real donation data.
    const project = mockCampaign.associatedImpactProjects!.find((p) => p.missionaryUsername)!;
    expect(screen.getByRole('link', { name: /^Ver perfil de/ })).toHaveAttribute(
      'href',
      `/user/${project.missionaryUsername}`
    );
  });

  it('copies current URL to clipboard and displays toast when clicking share button', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    render(<CampaignDetailView campaign={mockCampaign} />);

    const shareBtn = screen.getByRole('button', { name: /compartilhar campanha/i });
    await user.click(shareBtn);

    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Link copiado para a área de transferência!',
      severity: 'success',
    });
  });

  it('reports a failed copy instead of a false success', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
      writable: true,
    });
    render(<CampaignDetailView campaign={mockCampaign} />);

    await user.click(screen.getByRole('button', { name: /compartilhar campanha/i }));

    expect(useFeedbackStore.getState().current).toMatchObject({ severity: 'error' });
  });

  it('names each project action after its project and warns about new tabs', () => {
    render(
      <CampaignDetailView campaign={{ ...mockCampaign, redirectUrl: 'https://exemplo.org' }} />
    );
    const project = mockCampaign.associatedImpactProjects![0];

    expect(screen.getByRole('heading', { level: 3, name: project.title })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Acessar Link Oficial (abre em nova aba)' })
    ).toHaveAttribute('target', '_blank');
  });

  it('keeps the banner decorative because the h1 already names the campaign', () => {
    const { container } = render(<CampaignDetailView campaign={mockCampaign} />);

    expect(screen.queryByRole('img', { name: mockCampaign.title })).not.toBeInTheDocument();
    expect(container.querySelector('img[alt=""]')).not.toBeNull();
  });

  it('falls back to sensible names and defaults for a sparse campaign', () => {
    const sparse: CampaignData = {
      ...mockCampaign,
      title: '',
      badge: '',
      bannerUrl: '',
      missionaryName: undefined,
      associatedImpactProjects: [
        {
          id: 'p-anon',
          title: 'Projeto sem missionário',
          description: 'Sem responsável definido.',
          imageUrl: '/landing-page/background.png',
        },
        {
          id: 'p-user',
          title: 'Projeto com usuário',
          description: 'Só o nome de usuário.',
          imageUrl: '/landing-page/background.png',
          missionaryUsername: 'joaozinho',
        },
      ],
    };
    renderInColorScheme(<CampaignDetailView campaign={sparse} />, 'dark');

    expect(screen.getByText('Oficial')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver perfil de joaozinho' })).toHaveAttribute(
      'href',
      '/user/joaozinho'
    );
  });

  it('says so when no impact project is linked yet', () => {
    renderInColorScheme(
      <CampaignDetailView campaign={{ ...mockCampaign, associatedImpactProjects: undefined }} />,
      'light'
    );

    expect(
      screen.getByRole('heading', { name: 'Projetos de Impacto Vinculados (0)' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('Nenhum projeto de impacto vinculado a esta campanha no momento.')
    ).toBeInTheDocument();
  });

  it('"Ir para Projetos de Impacto" moves focus to the project list', async () => {
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();
    render(<CampaignDetailView campaign={mockCampaign} />);

    await user.click(screen.getByRole('button', { name: 'Ir para Projetos de Impacto' }));

    expect(document.getElementById('projetos-associados')).toHaveFocus();
  });
});
