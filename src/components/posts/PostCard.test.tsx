import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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

  it('shows ready images in order and says which ones are still processing or failed', () => {
    const image = (n: number, order: number, status: string, url: string | null) => ({
      id: `019a0000-0000-7000-9000-00000000000${n}`,
      order,
      imageAssetId: `019a0000-0000-7000-9000-0000000000a${n}`,
      createdAt: post.createdAt,
      image: { id: `019a0000-0000-7000-9000-0000000000b${n}`, status, url },
    });
    const withImages = {
      ...post,
      highlightLink: null,
      images: [
        image(1, 3, 'FAILED', null),
        image(2, 1, 'READY', 'https://cdn.exemplo.org/foto.jpg'),
        image(3, 2, 'PROCESSING', null),
        // A "ready" image with an unsafe URL is never rendered as an <img>.
        image(4, 4, 'READY', 'javascript:alert(1)'),
      ],
    } as unknown as Post;
    render(<PostCard post={withImages} />);

    expect(screen.getByRole('img', { name: 'Imagem 1 da postagem' })).toHaveAttribute(
      'src',
      'https://cdn.exemplo.org/foto.jpg'
    );
    expect(screen.getAllByRole('img', { name: /da postagem/ })).toHaveLength(1);
    expect(
      screen.getAllByText('Imagem em processamento. Ela aparecerá quando estiver pronta.')
    ).toHaveLength(2);
    expect(screen.getByText('Não foi possível processar esta imagem.')).toBeInTheDocument();
    // No author: a generic name and no link or owner actions.
    expect(screen.getByText('Missionário')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Editar postagem' })).toBeNull();
  });

  it('names the player after a generic author when the post has none', async () => {
    const user = userEvent.setup();
    render(<PostCard post={post} />);

    await user.click(screen.getByRole('button', { name: 'Carregar vídeo do YouTube' }));

    expect(
      screen.getByTitle(/vídeo do youtube da postagem de missionário em/i)
    ).toBeInTheDocument();
  });

  it('gives the owner edit and delete actions, blocked while busy', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const { rerender } = render(
      <PostCard post={post} author={{ name: 'Samuel' }} onEdit={onEdit} onDelete={onDelete} />
    );

    await user.click(screen.getByRole('button', { name: 'Editar postagem' }));
    await user.click(screen.getByRole('button', { name: 'Excluir postagem' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);

    rerender(
      <PostCard
        post={post}
        author={{ name: 'Samuel' }}
        onEdit={onEdit}
        onDelete={onDelete}
        loading
      />
    );
    expect(screen.getByRole('button', { name: 'Excluir postagem' })).toBeDisabled();
  });
});
