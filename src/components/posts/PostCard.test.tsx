import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Post } from '@/schemas/post.schema';
import PostCard from './PostCard';

const post = {
  id: '019a0000-0000-7000-9000-0000000000p1',
  missionaryId: '019a0000-0000-7000-9000-0000000000m1',
  content: 'Culto no campo hoje.',
  highlightLink: 'https://www.youtube.com/watch?v=abcdefghijk',
  slug: 'culto-no-campo',
  createdAt: '2026-10-20T12:00:00.000Z',
  images: [],
} as unknown as Post;

describe('PostCard', () => {
  it('warns that the highlighted link opens a new tab (WCAG 3.2.5)', () => {
    render(<PostCard post={post} author={{ name: 'Samuel' }} />);

    expect(screen.getByRole('link', { name: /abre em nova aba/i })).toHaveAttribute(
      'target',
      '_blank'
    );
  });

  it('loads the video with captions, a distinct title and moves focus to the player', async () => {
    const user = userEvent.setup();
    render(<PostCard post={post} author={{ name: 'Samuel' }} />);

    await user.click(screen.getByRole('button', { name: 'Carregar vídeo do YouTube' }));

    const player = screen.getByTitle(/vídeo do youtube da postagem de samuel em/i);
    expect(player).toHaveAttribute('src', expect.stringContaining('cc_load_policy=1'));
    await waitFor(() => expect(player).toHaveFocus());
  });
});
