import { screen, waitFor } from '@testing-library/react';
import { expect, type Mock } from 'vitest';
import { ApiError } from '@/lib/api/client';

/** What the API answers when it asks for a one-second wait (backend ADR-0047). */
export const limitedFor1s = () =>
  new ApiError('Muitas tentativas em pouco tempo.', 429, {}, 'E_TOO_MANY_REQUESTS', 1);

/**
 * After a limited submit: the button shows the countdown and is disabled, then
 * comes back with its own label, screen readers are told, and nothing was resent.
 */
export async function expectWaitThenRetry(label: RegExp, request: Mock) {
  expect(await screen.findByRole('button', { name: 'Aguarde 1 s' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();

  await waitFor(() => expect(screen.getByRole('button', { name: label })).toBeEnabled(), {
    timeout: 4000,
  });
  expect(screen.getByText('Você já pode tentar novamente.')).toHaveAttribute('role', 'status');
  expect(request).toHaveBeenCalledTimes(1);
}
