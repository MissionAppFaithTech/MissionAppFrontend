import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import CampaignVideoPlayer from './CampaignVideoPlayer';

describe('CampaignVideoPlayer component', () => {
  it('renders iframe when valid YouTube URL is provided', () => {
    render(
      <CampaignVideoPlayer
        videoUrl="https://www.youtube.com/watch?v=5dsGWM5XGdg"
        title="Test Campaign Video"
      />
    );

    expect(
      screen.getByRole('heading', { level: 3, name: /vídeo oficial da campanha/i })
    ).toBeInTheDocument();
    const iframe = screen.getByTitle('Vídeo: Test Campaign Video');
    expect(iframe).toBeInTheDocument();
    expect(iframe).toHaveAttribute(
      'src',
      'https://www.youtube-nocookie.com/embed/5dsGWM5XGdg?cc_load_policy=1&cc_lang_pref=pt&hl=pt-BR'
    );
  });

  it('embeds Vimeo links with the Portuguese captions track and says where captions are', () => {
    render(<CampaignVideoPlayer videoUrl="https://vimeo.com/76979871" title="Campanha" />);

    expect(screen.getByTitle('Vídeo: Campanha')).toHaveAttribute(
      'src',
      'https://player.vimeo.com/video/76979871?texttrack=pt'
    );
    expect(screen.getByText(/legendas em português/i)).toBeInTheDocument();
  });

  it('renders nothing when no videoUrl or invalid URL is provided', () => {
    const { container } = render(<CampaignVideoPlayer videoUrl="" />);
    expect(container.firstChild).toBeNull();
  });

  it('keeps the heading and the player in dark mode', () => {
    renderInColorScheme(
      <CampaignVideoPlayer videoUrl="https://vimeo.com/76979871" title="Campanha" />,
      'dark'
    );

    expect(
      screen.getByRole('heading', { level: 3, name: /vídeo oficial da campanha/i })
    ).toBeInTheDocument();
    expect(screen.getByTitle('Vídeo: Campanha')).toBeInTheDocument();
  });
});
