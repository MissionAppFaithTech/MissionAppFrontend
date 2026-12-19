import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProfileError from './error';

describe('public profile error boundary (/profile/missionary/[username])', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('explains that the profile could not load and retries on demand', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const retry = vi.fn();
    const error = new Error('upstream 503');
    const user = userEvent.setup();

    render(<ProfileError error={error} retry={retry} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Não foi possível carregar o perfil' })
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/o servidor não respondeu agora/i);
    expect(consoleError).toHaveBeenCalledWith(error);

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
