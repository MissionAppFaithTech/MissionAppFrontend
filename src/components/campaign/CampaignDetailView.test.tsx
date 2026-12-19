import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CampaignDetailView from './CampaignDetailView';
import { mockCampaign } from '@/mocks/campaign';
import { useFeedbackStore } from '@/stores/feedbackStore';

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
});
