import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderInColorScheme } from '@/test/colorScheme';
import { COUNCIL_PLAYLIST } from './churchGuideData';
import ChurchVideoPlaylistSection from './ChurchVideoPlaylistSection';

describe('ChurchVideoPlaylistSection', () => {
  it.each(['light', 'dark'] as const)(
    'embeds the course playlist, lists its topics and links to YouTube (%s)',
    (mode) => {
      renderInColorScheme(<ChurchVideoPlaylistSection />, mode);

      const region = screen.getByRole('region', { name: COUNCIL_PLAYLIST.title });
      expect(
        within(region).getByTitle('Playlist do Curso: Como criar um conselho missionário')
      ).toHaveAttribute('src', COUNCIL_PLAYLIST.embedUrl);
      expect(within(region).getByText(COUNCIL_PLAYLIST.description)).toBeInTheDocument();
      for (const topic of COUNCIL_PLAYLIST.topics) {
        expect(within(region).getByText(topic)).toBeInTheDocument();
      }
      const youtube = within(region).getByRole('link', {
        name: 'Assistir Playlist no YouTube (abre em nova aba)',
      });
      expect(youtube).toHaveAttribute('href', COUNCIL_PLAYLIST.playlistUrl);
      expect(youtube).toHaveAttribute('target', '_blank');
    }
  );
});
