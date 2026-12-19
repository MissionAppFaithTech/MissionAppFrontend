import { render, screen, waitFor, within } from '@testing-library/react';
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

  it('opens DonationModal when clicking "Ofertar na Campanha"', async () => {
    const user = userEvent.setup();
    render(<CampaignDetailView campaign={mockCampaign} />);

    const ofertarBtn = screen.getByRole('button', { name: /ofertar na campanha/i });
    await user.click(ofertarBtn);

    expect(screen.getByRole('heading', { name: /ofertar na missão/i })).toBeInTheDocument();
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

    expect(
      screen.getByRole('button', { name: `Ofertar no projeto ${project.title}` })
    ).toBeInTheDocument();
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

  it('offers on a project in the name of its missionary, and closes the modal', async () => {
    const user = userEvent.setup();
    render(<CampaignDetailView campaign={mockCampaign} />);
    const project = mockCampaign.associatedImpactProjects![0];

    await user.click(screen.getByRole('button', { name: `Ofertar no projeto ${project.title}` }));

    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(`Apoie o ministério de ${project.missionaryName}`)
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Fechar modal de doação' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('falls back to sensible names and defaults for a sparse campaign', async () => {
    const user = userEvent.setup();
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

    // A project without a missionary keeps the campaign's default recipient.
    await user.click(
      screen.getByRole('button', { name: 'Ofertar no projeto Projeto sem missionário' })
    );
    expect(screen.getByText('Apoie o ministério de Samuel Mendonça')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar modal de doação' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // An untitled campaign is offered as "Campanha Oficial".
    await user.click(screen.getByRole('button', { name: 'Ofertar na campanha' }));
    expect(screen.getByText('Apoie o ministério de Campanha Oficial')).toBeInTheDocument();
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
