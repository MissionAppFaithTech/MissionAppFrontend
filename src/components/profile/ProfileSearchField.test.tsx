import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import ProfileSearchField from './ProfileSearchField';

describe('ProfileSearchField component', () => {
  it('is a link named by its placeholder text, not a read-only text box', () => {
    render(<ProfileSearchField placeholder="Pesquisar missionário" />);

    const link = screen.getByRole('link', { name: 'Pesquisar missionário' });
    expect(link).toHaveAttribute('href', '/explore');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('points to a custom href when provided', () => {
    render(<ProfileSearchField href="/custom-search" />);

    expect(screen.getByRole('link', { name: 'Pesquisar missionário' })).toHaveAttribute(
      'href',
      '/custom-search'
    );
  });

  it('is reachable with the keyboard', async () => {
    const user = userEvent.setup();
    render(<ProfileSearchField />);

    await user.tab();

    expect(screen.getByRole('link', { name: 'Pesquisar missionário' })).toHaveFocus();
  });

  it('marks itself busy while the search page opens', async () => {
    const user = userEvent.setup();
    render(<ProfileSearchField />);
    const link = screen.getByRole('link', { name: 'Pesquisar missionário' });
    link.addEventListener('click', (event) => event.preventDefault());

    await user.click(link);

    expect(link).toHaveAttribute('aria-busy', 'true');
  });
});
