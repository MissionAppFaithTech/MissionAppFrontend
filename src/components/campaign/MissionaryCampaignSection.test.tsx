import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MissionaryCampaignSection from './MissionaryCampaignSection';
import { mockCampaign } from '@/mocks/campaign';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { renderInColorScheme } from '@/test/colorScheme';

describe('MissionaryCampaignSection component', () => {
  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
  });

  it('renders campaign details, badge, churchDay, and action buttons', () => {
    render(<MissionaryCampaignSection campaign={mockCampaign} />);

    expect(screen.getByRole('heading', { name: mockCampaign.title })).toBeInTheDocument();
    expect(screen.getByText(mockCampaign.subtitle)).toBeInTheDocument();
    expect(screen.getByText(mockCampaign.badge)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(mockCampaign.churchDay, 'i'))).toBeInTheDocument();

    // "Ver Página da Campanha" link
    expect(screen.getByRole('link', { name: /ver página da campanha/i })).toHaveAttribute(
      'href',
      `/campaign/${mockCampaign.id}`
    );
  });

  it('offers no donation: a campaign has no Pix or bank data of its own', () => {
    render(<MissionaryCampaignSection campaign={mockCampaign} />);

    expect(screen.queryByRole('button', { name: /ofertar/i })).not.toBeInTheDocument();
  });

  it('reports a failed copy instead of a false success', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
      writable: true,
    });
    render(<MissionaryCampaignSection campaign={mockCampaign} />);

    await user.click(screen.getByRole('button', { name: /compartilhar campanha/i }));

    expect(useFeedbackStore.getState().current).toMatchObject({ severity: 'error' });
  });

  it('keeps the subtitle and the official day as text, not headings', () => {
    render(<MissionaryCampaignSection campaign={mockCampaign} />);

    expect(screen.queryByRole('heading', { name: mockCampaign.subtitle })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /dia oficial/i })).not.toBeInTheDocument();
  });

  it('copies current URL to clipboard and displays toast when clicking share button', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    render(<MissionaryCampaignSection campaign={mockCampaign} />);

    const shareBtn = screen.getByRole('button', { name: /compartilhar campanha/i });
    await user.click(shareBtn);

    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Link copiado para a área de transferência!',
      severity: 'success',
    });
  });

  it('renders informative empty state when campaign is null', () => {
    render(<MissionaryCampaignSection campaign={null} />);

    expect(
      screen.getByRole('heading', { name: /nenhuma campanha ativa no momento/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/as campanhas de divulgação são criadas e promovidas oficialmente/i)
    ).toBeInTheDocument();
  });

  it('shows the empty state in dark mode too', () => {
    renderInColorScheme(<MissionaryCampaignSection campaign={null} />, 'dark');

    expect(
      screen.getByRole('heading', { name: 'Nenhuma campanha ativa no momento' })
    ).toBeInTheDocument();
  });

  it('falls back to the official seal (dark mode)', () => {
    renderInColorScheme(
      <MissionaryCampaignSection campaign={{ ...mockCampaign, badge: '' }} />,
      'dark'
    );

    expect(screen.getByText('Selo Oficial de Campanha')).toBeInTheDocument();
  });
});
