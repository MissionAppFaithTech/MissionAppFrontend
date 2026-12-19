import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import AccessibilityPreferencesButton, { A11yPreferencesSync } from './AccessibilityPreferences';
import {
  A11Y_STORAGE_KEY,
  DEFAULT_A11Y_PREFERENCES,
  useA11yPreferencesStore,
} from '@/stores/a11yPreferencesStore';

describe('AccessibilityPreferences', () => {
  beforeEach(() => {
    localStorage.clear();
    useA11yPreferencesStore.setState({ ...DEFAULT_A11Y_PREFERENCES });
  });

  it('opens a labelled dialog from the header button', async () => {
    const user = userEvent.setup();
    render(<AccessibilityPreferencesButton />);

    await user.click(screen.getByRole('button', { name: /preferências de acessibilidade/i }));

    const dialog = screen.getByRole('dialog', { name: /acessibilidade/i });
    expect(dialog).toHaveAccessibleDescription(/ajuste a leitura/i);
    expect(within(dialog).getByRole('group', { name: /tamanho do texto/i })).toBeInTheDocument();
  });

  it('changes text size and toggles options with plain-language descriptions', async () => {
    const user = userEvent.setup();
    render(<AccessibilityPreferencesButton />);
    await user.click(screen.getByRole('button', { name: /preferências de acessibilidade/i }));

    await user.click(screen.getByRole('button', { name: /maior \(130%\)/i }));
    const reduceMotion = screen.getByRole('switch', { name: /reduzir movimento/i });
    expect(reduceMotion).toHaveAccessibleDescription(/desliga animações/i);
    await user.click(reduceMotion);

    expect(useA11yPreferencesStore.getState().fontScale).toBe(130);
    expect(useA11yPreferencesStore.getState().reduceMotion).toBe(true);
    expect(document.documentElement.getAttribute('data-a11y-font-scale')).toBe('130');
  });

  it('restores defaults and closes with Escape, returning focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<AccessibilityPreferencesButton />);
    const trigger = screen.getByRole('button', { name: /preferências de acessibilidade/i });
    await user.click(trigger);

    await user.click(screen.getByRole('switch', { name: /alto contraste/i }));
    await user.click(screen.getByRole('button', { name: /restaurar padrão/i }));
    expect(useA11yPreferencesStore.getState().highContrast).toBe(false);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('restores the saved preferences on mount and applies them to the page', async () => {
    localStorage.setItem(
      A11Y_STORAGE_KEY,
      JSON.stringify({
        state: { ...DEFAULT_A11Y_PREFERENCES, fontScale: 115, underlineLinks: true },
        version: 1,
      })
    );

    render(<A11yPreferencesSync />);

    await waitFor(() => expect(useA11yPreferencesStore.getState().fontScale).toBe(115));
    expect(useA11yPreferencesStore.getState().underlineLinks).toBe(true);
    expect(document.documentElement.getAttribute('data-a11y-font-scale')).toBe('115');
    expect(document.documentElement.getAttribute('data-a11y-underline-links')).toBe('true');
  });

  it('applies a single sx object passed by the header on top of its own styles', () => {
    render(<AccessibilityPreferencesButton sx={{ ml: 1 }} />);

    const trigger = screen.getByRole('button', { name: /preferências de acessibilidade/i });
    expect(trigger).toHaveStyle({ marginLeft: '8px', minWidth: '44px', minHeight: '44px' });
  });

  it('applies every entry of an sx array passed by the header', () => {
    render(<AccessibilityPreferencesButton sx={[{ ml: 1 }, { mr: 2 }]} />);

    const trigger = screen.getByRole('button', { name: /preferências de acessibilidade/i });
    expect(trigger).toHaveStyle({ marginLeft: '8px', marginRight: '16px' });
  });

  it('keeps the current text size when its option is tapped again', async () => {
    const user = userEvent.setup();
    render(<AccessibilityPreferencesButton />);
    await user.click(screen.getByRole('button', { name: /preferências de acessibilidade/i }));

    const larger = screen.getByRole('button', { name: /maior \(130%\)/i });
    await user.click(larger);
    await user.click(larger);

    expect(useA11yPreferencesStore.getState().fontScale).toBe(130);
    expect(larger).toHaveAttribute('aria-pressed', 'true');
  });
});
