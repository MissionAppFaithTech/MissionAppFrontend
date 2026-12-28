import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import type { PostsPage } from '@/schemas/post.schema';
import { listPosts, setPostLike } from '@/services/post.service';
import { useFeedbackStore } from '@/stores/feedbackStore';
import { postFixture, POST_ID } from '@/test/posts';
import { authenticatedSession, renderAsViewer } from '@/test/session';
import { ANONYMOUS_SESSION } from '@/lib/auth/session';
import PublicMissionaryPosts from './PublicMissionaryPosts';

vi.mock('@/services/post.service', () => ({ listPosts: vi.fn(), setPostLike: vi.fn() }));
vi.mock('@/services/report.service', () => ({ submitReport: vi.fn() }));

const SECOND_ID = '019a0000-0000-7000-8000-000000000222';
const page = (posts: PostsPage['data']['posts'], hasMore = false): PostsPage => ({
  data: { posts },
  meta: { nextCursor: hasMore ? 'cursor-2' : null, hasMore },
});
const firstPost = { ...postFixture, content: 'Notícias do campo', likesCount: 3 };
const secondPost = { ...postFixture, id: SECOND_ID, content: 'Segunda notícia', likesCount: 0 };

function renderPosts(initialPage: PostsPage | null, session = ANONYMOUS_SESSION) {
  return renderAsViewer(
    <PublicMissionaryPosts
      username="samuel_m"
      missionaryName="Samuel Mendonça"
      initialPage={initialPage}
    />,
    session
  );
}

const likeButton = (article: HTMLElement) =>
  within(article).getByRole('button', { name: /curtir postagem/i });

beforeEach(() => {
  vi.mocked(listPosts).mockReset();
  vi.mocked(setPostLike).mockReset();
  useFeedbackStore.setState({ current: null });
  window.history.replaceState(null, '', '/user/samuel_m');
});

describe('PublicMissionaryPosts', () => {
  it('shows a visitor the posts the server read, with their like counts', async () => {
    await renderPosts(page([firstPost]));

    const article = screen.getByRole('article');
    expect(within(article).getByText('Notícias do campo')).toBeVisible();
    expect(within(article).getByText('Samuel Mendonça')).toBeVisible();
    expect(likeButton(article)).toHaveAccessibleName('Curtir postagem · 3 curtidas');
    expect(likeButton(article)).toHaveAttribute('aria-pressed', 'false');
    expect(listPosts).not.toHaveBeenCalled();
  });

  it.each([
    [/curtir postagem/i, 'Para curtir esta postagem'],
    [/salvar postagem/i, 'Para salvar esta postagem'],
    [/orar ·/i, 'Para dizer que está orando por esta postagem'],
  ])('asks a visitor to log in before %s and changes nothing', async (name, text) => {
    const user = userEvent.setup();
    await renderPosts(page([firstPost]));

    const trigger = screen.getByRole('button', { name });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Entre para continuar' });
    expect(dialog).toHaveTextContent(text);
    expect(within(dialog).getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      '/login?next=%2Fuser%2Fsamuel_m'
    );
    expect(setPostLike).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute('aria-pressed', 'false');
    expect(useFeedbackStore.getState().current).toBeNull();
  });

  it('asks a visitor to log in before reporting a post', async () => {
    const user = userEvent.setup();
    await renderPosts(page([firstPost]));

    await user.click(screen.getByRole('button', { name: 'Mais opções da postagem' }));
    await user.click(screen.getByRole('menuitem', { name: 'Denunciar' }));

    expect(await screen.findByRole('dialog', { name: 'Entre para continuar' })).toHaveTextContent(
      'Para denunciar esta postagem'
    );
  });

  it("reads a member's own view of the posts, so a liked post shows as liked", async () => {
    vi.mocked(listPosts).mockResolvedValue(page([{ ...firstPost, isLiked: true, likesCount: 4 }]));
    await renderPosts(page([firstPost]), authenticatedSession('SUPPORTER'));

    await waitFor(() =>
      expect(likeButton(screen.getByRole('article'))).toHaveAttribute('aria-pressed', 'true')
    );
    expect(listPosts).toHaveBeenCalledWith({ username: 'samuel_m', cursor: undefined, limit: 20 });
    expect(likeButton(screen.getByRole('article'))).toHaveAccessibleName(
      'Curtir postagem · 4 curtidas'
    );
  });

  it("shows a like given while the member's own posts were still loading", async () => {
    // The click cancels the first read, whose answer would not have the like yet.
    vi.mocked(listPosts)
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue(page([{ ...firstPost, isLiked: true, likesCount: 4 }]));
    vi.mocked(setPostLike).mockResolvedValue({ liked: true, likesCount: 4 });
    await renderPosts(page([firstPost]), authenticatedSession('SUPPORTER'));

    await userEvent.click(likeButton(screen.getByRole('article')));

    await waitFor(() =>
      expect(likeButton(screen.getByRole('article'))).toHaveAccessibleName(
        'Curtir postagem · 4 curtidas'
      )
    );
    expect(likeButton(screen.getByRole('article'))).toHaveAttribute('aria-pressed', 'true');
  });

  it('likes at once for a member and keeps the count the backend confirms', async () => {
    vi.mocked(listPosts).mockResolvedValue(page([firstPost]));
    let confirm!: (value: { liked: boolean; likesCount: number }) => void;
    vi.mocked(setPostLike).mockReturnValue(
      new Promise((resolve) => {
        confirm = resolve;
      })
    );
    const user = userEvent.setup();
    await renderPosts(page([firstPost]), authenticatedSession('SUPPORTER'));
    await waitFor(() => expect(listPosts).toHaveBeenCalled());

    await user.click(likeButton(screen.getByRole('article')));

    // Optimistic (NF 3.1): before the API answers.
    expect(likeButton(screen.getByRole('article'))).toHaveAccessibleName(
      'Curtir postagem · 4 curtidas'
    );
    expect(likeButton(screen.getByRole('article'))).toHaveAttribute('aria-pressed', 'true');
    expect(setPostLike).toHaveBeenCalledWith(POST_ID, true);
    // A second click while the first is in flight does nothing.
    await user.click(likeButton(screen.getByRole('article')));
    expect(setPostLike).toHaveBeenCalledTimes(1);

    await act(async () => confirm({ liked: true, likesCount: 10 }));
    await waitFor(() =>
      expect(likeButton(screen.getByRole('article'))).toHaveAccessibleName(
        'Curtir postagem · 10 curtidas'
      )
    );
  });

  it('unlikes, and puts the like back with an error when the API fails', async () => {
    vi.mocked(listPosts).mockResolvedValue(page([{ ...firstPost, isLiked: true, likesCount: 1 }]));
    vi.mocked(setPostLike).mockRejectedValueOnce(new ApiError('Muitas ações. Aguarde.', 429));
    const user = userEvent.setup();
    await renderPosts(null, authenticatedSession('MISSIONARY'));
    const article = await screen.findByRole('article');
    await waitFor(() => expect(likeButton(article)).toHaveAttribute('aria-pressed', 'true'));

    await user.click(likeButton(article));

    expect(setPostLike).toHaveBeenCalledWith(POST_ID, false);
    await waitFor(() =>
      expect(useFeedbackStore.getState().current).toEqual(
        expect.objectContaining({ message: 'Muitas ações. Aguarde.', severity: 'error' })
      )
    );
    expect(likeButton(screen.getByRole('article'))).toHaveAccessibleName(
      'Curtir postagem · 1 curtida'
    );
    expect(likeButton(screen.getByRole('article'))).toHaveAttribute('aria-pressed', 'true');
  });

  it('says a generic error when the like fails without a message', async () => {
    vi.mocked(listPosts).mockResolvedValue(page([firstPost]));
    vi.mocked(setPostLike).mockRejectedValueOnce(new Error('offline'));
    const user = userEvent.setup();
    await renderPosts(page([firstPost]), authenticatedSession('SUPPORTER'));
    await waitFor(() => expect(listPosts).toHaveBeenCalled());

    await user.click(likeButton(screen.getByRole('article')));

    await waitFor(() =>
      expect(useFeedbackStore.getState().current?.message).toBe(
        'Não foi possível curtir. Tente de novo.'
      )
    );
  });

  it('lets a member save and pray on this screen, saying so', async () => {
    vi.mocked(listPosts).mockResolvedValue(page([firstPost]));
    const user = userEvent.setup();
    await renderPosts(page([firstPost]), authenticatedSession('SUPPORTER'));

    await user.click(screen.getByRole('button', { name: 'Salvar postagem' }));
    expect(screen.getByRole('button', { name: 'Salvar postagem' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(useFeedbackStore.getState().current?.message).toBe('Postagem salva aos seus favoritos!');
    await user.click(screen.getByRole('button', { name: 'Salvar postagem' }));
    expect(useFeedbackStore.getState().current?.message).toBe('Postagem removida dos salvos.');

    await user.click(screen.getByRole('button', { name: 'Orar · 0' }));
    expect(screen.getByRole('button', { name: 'Orar · 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('copies the profile link from "Compartilhar", and says when it cannot', async () => {
    const user = userEvent.setup();
    await renderPosts(page([firstPost]));
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');

    await user.click(screen.getByRole('button', { name: 'Compartilhar postagem' }));
    expect(writeText).toHaveBeenCalledWith('http://localhost:3000/user/samuel_m');
    expect(useFeedbackStore.getState().current?.message).toBe('Link do perfil copiado.');

    writeText.mockRejectedValueOnce(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Compartilhar postagem' }));
    await waitFor(() => expect(useFeedbackStore.getState().current?.severity).toBe('error'));
  });

  it('loads more posts on request', async () => {
    vi.mocked(listPosts).mockResolvedValue(page([secondPost]));
    const user = userEvent.setup();
    await renderPosts(page([firstPost], true));

    await user.click(screen.getByRole('button', { name: 'Ver mais postagens' }));

    expect(await screen.findByText('Segunda notícia')).toBeVisible();
    expect(listPosts).toHaveBeenCalledWith({ username: 'samuel_m', cursor: 'cursor-2', limit: 20 });
    expect(screen.queryByRole('button', { name: 'Ver mais postagens' })).not.toBeInTheDocument();
  });

  it('says so when the missionary has not posted yet, pointing to other missions', async () => {
    await renderPosts(page([]));
    expect(screen.getByRole('heading', { level: 2, name: 'Nenhuma postagem ainda' })).toBeVisible();
    expect(screen.getByText('Samuel Mendonça ainda não publicou postagens.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Explorar outras missões' })).toHaveAttribute(
      'href',
      '/explore'
    );
  });

  it('loads the posts in the browser when the server could not, announcing it', async () => {
    let answer!: (value: PostsPage) => void;
    vi.mocked(listPosts).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    await renderPosts(null);

    expect(screen.getByRole('status')).toHaveTextContent('Carregando postagens…');
    await waitFor(() => expect(listPosts).toHaveBeenCalled());
    await act(async () => answer(page([firstPost])));
    expect(await screen.findByText('Notícias do campo')).toBeVisible();
  });

  it('offers a retry when the posts cannot be loaded at all', async () => {
    vi.mocked(listPosts).mockRejectedValueOnce(new Error('down'));
    const user = userEvent.setup();
    await renderPosts(null);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível carregar as postagens.');

    vi.mocked(listPosts).mockResolvedValueOnce(page([firstPost]));
    await user.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Notícias do campo')).toBeVisible();
  });
});
