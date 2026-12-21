import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import ProfileSearchField from './ProfileSearchField';
import { createAppTheme } from '@/theme/theme';
import { resolvedStyle } from '@/test/resolvedStyle';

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
  it('stops looking busy if the page has not changed after a while', () => {
    vi.useFakeTimers();
    try {
      render(<ProfileSearchField />);
      const link = screen.getByRole('link', { name: 'Pesquisar missionário' });
      link.addEventListener('click', (event) => event.preventDefault());

      fireEvent.click(link);
      expect(link).toHaveAttribute('aria-busy', 'true');

      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(link).not.toHaveAttribute('aria-busy');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['light', 'var(--mui-palette-background-paper)', 'var(--mui-palette-primary-main)'],
    ['dark', 'var(--mui-palette-action2-fieldBg)', 'var(--mui-palette-text-primary)'],
  ] as const)('uses the %s scheme field surface and icon color', (mode, background, icon) => {
    render(
      <ThemeProvider
        theme={createAppTheme()}
        defaultMode={mode}
        storageManager={null}
        colorSchemeNode={null}
        forceThemeRerender
      >
        <ProfileSearchField />
      </ThemeProvider>
    );

    const link = screen.getByRole('link', { name: 'Pesquisar missionário' });
    expect(getComputedStyle(link).backgroundColor).toBe(
      resolvedStyle('backgroundColor', background, link)
    );
    const searchIcon = screen.getByTestId('SearchIcon');
    expect(getComputedStyle(searchIcon).color).toBe(resolvedStyle('color', icon, searchIcon));
  });

  it.each([
    ['light', 'var(--mui-palette-primary-main)'],
    ['dark', 'var(--mui-palette-accent-main)'],
  ] as const)('colors the loading spinner for the %s scheme', async (mode, color) => {
    const user = userEvent.setup();
    render(
      <ThemeProvider
        theme={createAppTheme()}
        defaultMode={mode}
        storageManager={null}
        colorSchemeNode={null}
        forceThemeRerender
      >
        <ProfileSearchField />
      </ThemeProvider>
    );
    const link = screen.getByRole('link', { name: 'Pesquisar missionário' });
    link.addEventListener('click', (event) => event.preventDefault());

    await user.click(link);

    const spinner = link.querySelector('.MuiCircularProgress-root')!;
    expect(getComputedStyle(spinner).color).toBe(resolvedStyle('color', color, spinner));
  });
});
