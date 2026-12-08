import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import VisitorProfilePostsSection from './VisitorProfilePostsSection';
import { mockSavedPosts } from '@/mocks/profile';
import { useFeedbackStore } from '@/stores/feedbackStore';

describe('VisitorProfilePostsSection Component', () => {
  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
  });

  it('renders visitor posts list and locked notice', () => {
    render(<VisitorProfilePostsSection posts={mockSavedPosts} />);

    expect(screen.getAllByText(mockSavedPosts[0].authorName).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(mockSavedPosts[0].content)).toBeInTheDocument();
    expect(screen.getByText(/veja todas as postagens e orações/i)).toBeInTheDocument();
  });

  it('renders EmptyState when posts array is empty', () => {
    render(<VisitorProfilePostsSection posts={[]} />);

    expect(
      screen.getByRole('heading', { level: 3, name: /nenhuma publicação no momento/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /este missionário ainda não compartilhou atualizações públicas ou pedidos de oração/i
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /explorar outras missões/i })).toHaveAttribute(
      'href',
      '/explore'
    );
  });

  it.each([
    [/curtir postagem/i, 'curtir postagens'],
    [/salvar postagem/i, 'salvar postagens'],
    [/orar ·/i, 'registrar orações'],
  ] as const)('prompts before %s and resumes browsing', async (label, context) => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<VisitorProfilePostsSection posts={[mockSavedPosts[0]]} />);
    const trigger = screen.getByRole('button', { name: label });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toHaveTextContent(context);
    await user.click(screen.getByRole('button', { name: 'Continuar navegando' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('copies current URL to clipboard and displays toast when clicking share button', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    render(<VisitorProfilePostsSection posts={mockSavedPosts} />);

    const shareButtons = screen.getAllByRole('button', { name: /compartilhar/i });
    expect(shareButtons.length).toBeGreaterThan(0);
    await user.click(shareButtons[0]);

    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);
    await waitFor(() =>
      expect(useFeedbackStore.getState().current).toMatchObject({
        message: 'Link copiado para a área de transferência!',
        severity: 'success',
      })
    );
  });

  it('says so when the browser refuses to copy the link', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
      writable: true,
    });

    render(<VisitorProfilePostsSection posts={mockSavedPosts} />);
    await user.click(screen.getAllByRole('button', { name: /compartilhar/i })[0]);

    await waitFor(() =>
      expect(useFeedbackStore.getState().current).toMatchObject({
        message: 'Não foi possível copiar o link. Copie pela barra de endereço.',
        severity: 'error',
      })
    );
  });
  it('shows zero likes and prayers for a post without counts', () => {
    render(
      <VisitorProfilePostsSection
        posts={[
          {
            id: 'p1',
            authorName: 'Ana',
            authorUsername: 'ana',
            createdAt: 'Hoje',
            type: 'post',
            content: 'Primeira atualização',
          },
        ]}
      />
    );

    expect(screen.getByText('Orar · 0')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });
});
