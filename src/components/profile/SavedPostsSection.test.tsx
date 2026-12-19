import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SavedPostsSection from './SavedPostsSection';
import { mockSavedPosts } from '@/mocks/profile';
import { useFeedbackStore } from '@/stores/feedbackStore';

describe('SavedPostsSection Component', () => {
  beforeEach(() => {
    useFeedbackStore.setState({ current: null });
  });

  it('renders saved posts list and handles prayer toggle', async () => {
    const user = userEvent.setup();
    render(<SavedPostsSection posts={mockSavedPosts} />);

    expect(screen.getAllByText(mockSavedPosts[0].authorName).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(mockSavedPosts[0].content)).toBeInTheDocument();

    const prayButtons = screen.getAllByRole('button', { name: /orar/i });
    expect(prayButtons.length).toBeGreaterThan(0);
    const wasPressed = prayButtons[0].getAttribute('aria-pressed');
    expect(['true', 'false']).toContain(wasPressed);

    await user.click(prayButtons[0]);

    // The state is exposed, not only the fill color (WCAG 1.4.1).
    expect(prayButtons[0]).toHaveAttribute(
      'aria-pressed',
      wasPressed === 'true' ? 'false' : 'true'
    );
  });

  it('reports a failed copy instead of a false success', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
      writable: true,
    });
    render(<SavedPostsSection posts={mockSavedPosts} />);

    await user.click(screen.getAllByRole('button', { name: /compartilhar/i })[0]);

    expect(useFeedbackStore.getState().current).toMatchObject({ severity: 'error' });
  });

  it('copies current URL to clipboard and displays toast when clicking share button', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    render(<SavedPostsSection posts={mockSavedPosts} />);

    const shareButtons = screen.getAllByRole('button', { name: /compartilhar/i });
    expect(shareButtons.length).toBeGreaterThan(0);
    await user.click(shareButtons[0]);

    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);
    expect(useFeedbackStore.getState().current).toMatchObject({
      message: 'Link copiado para a área de transferência!',
      severity: 'success',
    });
  });
  it('counts prayers up and down and shows zero for posts without counts', async () => {
    const user = userEvent.setup();
    const base = {
      authorName: 'Ana',
      authorUsername: 'ana',
      createdAt: 'Hoje',
      type: 'post' as const,
    };
    render(
      <SavedPostsSection
        posts={[
          { ...base, id: 'a', content: 'Já orei', prayersCount: 3, hasPrayed: true, likesCount: 2 },
          { ...base, id: 'b', content: 'Sem contagem' },
        ]}
      />
    );

    const [prayed, empty] = screen.getAllByRole('article');
    await user.click(within(prayed).getByRole('button', { name: 'Orar · 3' }));
    expect(within(prayed).getByRole('button', { name: 'Orar · 2' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    expect(within(empty).getByText('0')).toBeInTheDocument();
    await user.click(within(empty).getByRole('button', { name: 'Orar · 0' }));
    expect(within(empty).getByRole('button', { name: 'Orar · 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('starts posts saved after the first render from their own prayer state', async () => {
    const user = userEvent.setup();
    const base = {
      authorName: 'Ana',
      authorUsername: 'ana',
      createdAt: 'Hoje',
      type: 'post' as const,
    };
    const { rerender } = render(<SavedPostsSection posts={[]} />);

    rerender(
      <SavedPostsSection
        posts={[
          { ...base, id: 'late', content: 'Chegou depois', prayersCount: 4, hasPrayed: true },
          { ...base, id: 'late-empty', content: 'Sem contagem' },
        ]}
      />
    );

    expect(screen.getByRole('button', { name: 'Orar · 0' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    const late = screen.getByRole('button', { name: 'Orar · 4' });
    expect(late).toHaveAttribute('aria-pressed', 'true');

    await user.click(late);
    expect(screen.getByRole('button', { name: 'Orar · 1' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});
