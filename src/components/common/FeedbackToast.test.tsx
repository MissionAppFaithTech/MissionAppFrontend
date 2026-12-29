import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FeedbackToast, { FEEDBACK_TOAST_DURATION_MS } from './FeedbackToast';
import { useFeedbackStore } from '@/stores/feedbackStore';

describe('FeedbackToast', () => {
  beforeEach(() => useFeedbackStore.setState({ current: null }));

  it('announces success politely and errors assertively', () => {
    render(<FeedbackToast />);

    act(() => useFeedbackStore.getState().notify('Perfil atualizado.'));
    expect(screen.getByRole('status')).toHaveTextContent('Perfil atualizado.');

    act(() => useFeedbackStore.getState().notify('Falhou.', 'error'));
    expect(screen.getByRole('alert')).toHaveTextContent('Falhou.');
  });

  it('can be dismissed with its labelled close button', async () => {
    const user = userEvent.setup();
    render(<FeedbackToast />);
    act(() => useFeedbackStore.getState().notify('Salvo.'));

    await user.click(screen.getByRole('button', { name: /fechar aviso/i }));

    expect(useFeedbackStore.getState().current).toBeNull();
  });

  it('names the severity in text, not only with color', () => {
    render(<FeedbackToast />);

    act(() => useFeedbackStore.getState().notify('Salvo.'));
    expect(screen.getByRole('status')).toHaveTextContent('Tudo certo');

    act(() => useFeedbackStore.getState().notify('Nenhuma alteração para salvar.', 'info'));
    expect(screen.getByRole('status')).toHaveTextContent('Aviso');

    act(() => useFeedbackStore.getState().notify('Falhou.', 'error'));
    expect(screen.getByRole('alert')).toHaveTextContent('Algo deu errado');
  });

  it('is polite for success and assertive for errors', () => {
    render(<FeedbackToast />);

    act(() => useFeedbackStore.getState().notify('Salvo.'));
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');

    act(() => useFeedbackStore.getState().notify('Falhou.', 'error'));
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
  });

  it('closes with Escape but not with a click elsewhere on the page', async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">Outro</button>
        <FeedbackToast />
      </>
    );
    act(() => useFeedbackStore.getState().notify('Salvo.'));

    await user.click(screen.getByRole('button', { name: 'Outro' }));
    expect(useFeedbackStore.getState().current?.message).toBe('Salvo.');

    await user.keyboard('{Escape}');
    expect(useFeedbackStore.getState().current).toBeNull();
  });

  describe('auto hide', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('dismisses itself after the reading time', () => {
      render(<FeedbackToast />);
      act(() => useFeedbackStore.getState().notify('Salvo.'));

      act(() => vi.advanceTimersByTime(FEEDBACK_TOAST_DURATION_MS - 100));
      expect(useFeedbackStore.getState().current).not.toBeNull();

      act(() => vi.advanceTimersByTime(200));
      expect(useFeedbackStore.getState().current).toBeNull();
    });

    it('keeps errors on screen until the user dismisses them (WCAG 2.2.1)', () => {
      render(<FeedbackToast />);
      act(() => useFeedbackStore.getState().notify('Não foi possível salvar.', 'error'));

      act(() => vi.advanceTimersByTime(FEEDBACK_TOAST_DURATION_MS * 5));

      expect(useFeedbackStore.getState().current?.message).toBe('Não foi possível salvar.');
      expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível salvar.');
    });
  });

  describe('when the next page is another document', () => {
    const leaveFor = (seconds: number) => {
      window.dispatchEvent(new Event('pagehide'));
      cleanup();
      // The new document starts with empty memory.
      useFeedbackStore.setState({ current: null });
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + seconds * 1000);
    };

    afterEach(() => {
      vi.restoreAllMocks();
      window.sessionStorage.clear();
    });

    it('shows the message there, only once', () => {
      render(<FeedbackToast />);
      act(() => useFeedbackStore.getState().notify('Sua conta foi desativada.', 'info'));
      leaveFor(2);

      const { unmount } = render(<FeedbackToast />);
      expect(screen.getByRole('status')).toHaveTextContent('Sua conta foi desativada.');

      unmount();
      useFeedbackStore.setState({ current: null });
      render(<FeedbackToast />);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('forgets the message of a page that was left long ago', () => {
      render(<FeedbackToast />);
      act(() => useFeedbackStore.getState().notify('Sua conta foi desativada.', 'info'));
      leaveFor(31);

      render(<FeedbackToast />);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
  });

  describe('over the button that was just pressed (WCAG 2.4.11)', () => {
    const page = document.documentElement;
    /** Presses a button at `top`, then shows a message from 500 to 600 px. */
    async function pressThenNotify(top: number, severity: 'error' | 'success' = 'error', left = 0) {
      const user = userEvent.setup();
      render(
        <>
          <button type="button">Salvar</button>
          <FeedbackToast />
        </>
      );
      const button = screen.getByRole('button', { name: 'Salvar' });
      const scrolled = vi.fn();
      button.scrollIntoView = scrolled;
      vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, top, 300, 40));
      vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(400, 500, 300, 100)
      );
      vi.stubGlobal('innerHeight', 700);
      await user.click(button);
      act(() => useFeedbackStore.getState().notify('Falhou.', severity));
      return scrolled;
    }
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('moves the button out from under an error, and frees the space when it is closed', async () => {
      const scrolled = await pressThenNotify(550, 'error', 400);
      expect(scrolled).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
      expect(page.style.scrollPaddingBottom).toBe('216px');
      expect(page.style.paddingBottom).toBe('216px');

      act(() => useFeedbackStore.getState().dismiss());
      expect(page.style.scrollPaddingBottom).toBe('');
      expect(page.style.paddingBottom).toBe('');
    });

    it.each([
      ['just above it', 460, 400],
      ['just below it', 600, 400],
      ['just to its left', 550, 100],
      ['just to its right', 550, 700],
    ])('leaves the page still with the button %s', async (_where, top, left) => {
      expect(await pressThenNotify(top, 'error', left)).not.toHaveBeenCalled();
    });

    it('changes nothing for a message that leaves by itself', async () => {
      expect(await pressThenNotify(550, 'success', 400)).not.toHaveBeenCalled();
      expect(page.style.paddingBottom).toBe('');
    });
  });
});
