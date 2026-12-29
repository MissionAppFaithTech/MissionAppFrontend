import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GlobalError from './global-error';

describe('GlobalError', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.className = '';
  });
  const open = async (retry = vi.fn()) => {
    const error = new Error('quebrou');
    await act(async () => {
      render(<GlobalError error={error} retry={retry} />, { container: document });
    });
    return { retry, error };
  };

  it('says what happened in Portuguese, keeps the error for the log and tries again', async () => {
    const { retry, error } = await open();
    expect(document.documentElement).toHaveAttribute('lang', 'pt-BR');
    expect(screen.getByRole('alert')).toHaveTextContent('Tente novamente em alguns instantes.');
    expect(console.error).toHaveBeenCalledWith(error);

    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it.each(['dark', 'light'])('keeps the %s theme of the page that broke', async (theme) => {
    document.documentElement.className = theme;
    await open();
    expect(document.documentElement).toHaveClass(theme);
  });
});
