import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithQuery } from '@/test/query';
import { postFixture, MISSIONARY_ID, IMAGE_ID } from '@/test/posts';
import { OwnerProfileProvider } from '@/components/profile/OwnerProfileProvider';
import { emptyProfile } from '@/services/profile.service';
import { listPosts, getPost, deletePost } from '@/services/post.service';
import FeedbackToast from '@/components/common/FeedbackToast';
import { useFeedbackStore } from '@/stores/feedbackStore';
import type { ProfileData } from '@/types/profile';
import ProfilePostsPage from './page';
vi.mock('@/services/post.service', () => ({
  listPosts: vi.fn(),
  getPost: vi.fn(),
  deletePost: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  uploadPostImage: vi.fn(),
}));
const foreign = {
  ...postFixture,
  id: IMAGE_ID,
  missionaryId: IMAGE_ID,
  content: '<script>alert(1)</script>',
};
beforeEach(() => {
  vi.clearAllMocks();
  useFeedbackStore.setState({ current: null });
  vi.mocked(listPosts).mockImplementation(async ({ missionaryId } = {}) => ({
    data: { posts: missionaryId ? [postFixture] : [postFixture, foreign] },
    meta: { hasMore: false, nextCursor: null },
  }));
  vi.mocked(getPost).mockResolvedValue(postFixture);
  vi.mocked(deletePost).mockResolvedValue({ id: postFixture.id });
});
function renderPage(overrides: Partial<ProfileData> = {}) {
  return renderWithQuery(
    <OwnerProfileProvider
      profile={{
        ...emptyProfile,
        missionaryId: MISSIONARY_ID,
        role: 'missionary',
        displayName: 'Ana',
        ...overrides,
      }}
    >
      <ProfilePostsPage />
      <FeedbackToast />
    </OwnerProfileProvider>
  );
}
describe('real posts UI', () => {
  it('filters own/general posts, renders content as text and hides foreign actions', async () => {
    renderPage();
    await screen.findByText(postFixture.content);
    expect(listPosts).toHaveBeenCalledWith(
      expect.objectContaining({ missionaryId: MISSIONARY_ID, limit: 20 })
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Geral' }));
    await screen.findByText(foreign.content);
    expect(screen.getAllByRole('button', { name: 'Excluir postagem' })).toHaveLength(1);
    expect(document.querySelector('article script')).toBeNull();
  });
  it('loads the current post before editing and confirms deletion', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Editar postagem' }));
    expect(getPost).toHaveBeenCalledWith(postFixture.id);
    expect(await screen.findByRole('textbox', { name: /legenda/i })).toHaveValue(
      postFixture.content
    );
    expect(screen.getByRole('button', { name: 'Editar postagem' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Excluir postagem' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Excluir postagem' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir postagem?' });
    expect(deletePost).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Excluir postagem' }));
    await waitFor(() => expect(deletePost).toHaveBeenCalledWith(postFixture.id));
  });

  it('opens an empty post form from "Postar" and returns the focus to it on cancel', async () => {
    renderPage();
    const user = userEvent.setup();
    await screen.findByText(postFixture.content);

    await user.click(screen.getByRole('button', { name: 'Postar' }));
    expect(await screen.findByRole('textbox', { name: /legenda/i })).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Postar' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Postar' })).toHaveFocus());
  });

  it('refuses to edit a post that now belongs to someone else', async () => {
    vi.mocked(getPost).mockResolvedValue({ ...postFixture, missionaryId: IMAGE_ID });
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Editar postagem' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você não pode editar esta postagem.'
    );
    expect(screen.queryByRole('textbox', { name: /legenda/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar postagem' })).toBeEnabled();
  });

  it.each([
    [new Error('Postagem não encontrada'), 'Postagem não encontrada'],
    ['offline', 'Não foi possível carregar a postagem'],
  ])('tells the user when the post to edit cannot be loaded (%s)', async (failure, message) => {
    vi.mocked(getPost).mockRejectedValue(failure);
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Editar postagem' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('textbox', { name: /legenda/i })).not.toBeInTheDocument();
  });

  it('keeps the dialog open with the error when the deletion fails, and closes on cancel', async () => {
    vi.mocked(deletePost).mockRejectedValue(new Error('Falha ao excluir a postagem'));
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Excluir postagem' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir postagem?' });
    await user.click(within(dialog).getByRole('button', { name: 'Excluir postagem' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Falha ao excluir a postagem'
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Excluir postagem?' })).not.toBeInTheDocument()
    );
  });

  it('announces a deleted post', async () => {
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Excluir postagem' }));
    const dialog = await screen.findByRole('dialog', { name: 'Excluir postagem?' });
    await user.click(within(dialog).getByRole('button', { name: 'Excluir postagem' }));

    expect(await screen.findByText('Postagem excluída.')).toBeInTheDocument();
  });

  it('shows the feed error with a retry that reloads the posts', async () => {
    vi.mocked(listPosts).mockRejectedValueOnce(new Error('Não foi possível carregar o feed'));
    renderPage();
    const user = userEvent.setup();

    expect(screen.getByRole('status')).toHaveTextContent('Carregando postagens…');
    expect(await screen.findByText('Não foi possível carregar o feed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByText(postFixture.content)).toBeInTheDocument();
  });

  it('says when there are no posts yet', async () => {
    vi.mocked(listPosts).mockResolvedValue({
      data: { posts: [] },
      meta: { hasMore: false, nextCursor: null },
    });
    renderPage();

    expect(await screen.findByText('Nenhuma postagem por aqui ainda.')).toBeInTheDocument();
  });

  it('loads the next page of posts on demand', async () => {
    const older = { ...postFixture, id: IMAGE_ID, content: 'Postagem mais antiga' };
    vi.mocked(listPosts).mockImplementation(async ({ cursor } = {}) =>
      cursor
        ? { data: { posts: [older] }, meta: { hasMore: false, nextCursor: null } }
        : { data: { posts: [postFixture] }, meta: { hasMore: true, nextCursor: 'next-page' } }
    );
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Carregar mais postagens' }));

    expect(await screen.findByText('Postagem mais antiga')).toBeInTheDocument();
    expect(listPosts).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'next-page' }));
    expect(
      screen.queryByRole('button', { name: 'Carregar mais postagens' })
    ).not.toBeInTheDocument();
  });

  it('shows no posting controls when the profile has no missionary record', async () => {
    renderPage({ missionaryId: undefined });

    expect(screen.getByRole('heading', { name: 'Postagens' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Postar' })).not.toBeInTheDocument();
    expect(listPosts).not.toHaveBeenCalled();
  });
});
