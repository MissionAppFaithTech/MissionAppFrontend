import { screen, waitFor } from '@testing-library/react';
import { renderWithQuery } from '@/test/query';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import UsernameAvailabilityField from './UsernameAvailabilityField';
import { checkUsernameAvailability } from '@/services/username.service';

vi.mock('@/services/username.service', () => ({
  checkUsernameAvailability: vi.fn(),
}));

const mockedCheck = vi.mocked(checkUsernameAvailability);

describe('UsernameAvailabilityField', () => {
  beforeEach(() => {
    mockedCheck.mockReset();
    mockedCheck.mockResolvedValue({
      available: true,
      username: 'novo_user',
      suggestions: [],
    });
  });

  it('does not check availability while the username is still the current one', () => {
    renderWithQuery(
      <UsernameAvailabilityField
        value="_samimendonca"
        onChange={vi.fn()}
        currentUsername="_SamiMendonca"
      />
    );

    expect(screen.getByLabelText(/nome de usuário/i)).toHaveValue('_samimendonca');
    expect(mockedCheck).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(/verificando disponibilidade/i)).not.toBeInTheDocument();
  });

  it('shows a green mark when a new username is available', async () => {
    renderWithQuery(
      <UsernameAvailabilityField
        value="novo_user"
        onChange={vi.fn()}
        currentUsername="_SamiMendonca"
      />
    );

    // Shown under the field and announced by the always-mounted status region (WCAG 4.1.3).
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('status')
          .some((el) => /nome de usuário disponível/i.test(el.textContent ?? ''))
      ).toBe(true)
    );
    expect(screen.getAllByText(/nome de usuário disponível/i)).toHaveLength(2);
    expect(document.querySelector('[data-testid="CheckIcon"]')).toBeTruthy();
    expect(mockedCheck).toHaveBeenCalledWith('novo_user');
  });

  it('shows taken state and suggestions when the username is already in use', async () => {
    const handleChange = vi.fn();
    mockedCheck.mockResolvedValue({
      available: false,
      username: 'allanna',
      suggestions: ['allanna1'],
    });

    renderWithQuery(
      <UsernameAvailabilityField
        value="allanna"
        onChange={handleChange}
        currentUsername="_SamiMendonca"
      />
    );

    await waitFor(() =>
      expect(screen.getAllByText(/este nome de usuário já está em uso/i)).toHaveLength(2)
    );
    expect(document.querySelector('[data-testid="CloseIcon"]')).toBeTruthy();

    const suggestion = screen.getByRole('button', { name: /usar nome de usuário allanna1/i });
    expect(suggestion).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(suggestion);
    expect(handleChange).toHaveBeenCalledWith('allanna1');
  });
});
