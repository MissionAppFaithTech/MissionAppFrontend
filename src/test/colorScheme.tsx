import type { ReactElement, ReactNode } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { render, type RenderOptions } from '@testing-library/react';
import { createAppTheme } from '@/theme/theme';

export type ColorSchemeMode = 'light' | 'dark';

/**
 * The app theme pinned to one color scheme. `forceThemeRerender` (as in `AppThemeProvider`)
 * makes `theme.palette.mode` read `mode`, so `sx` callbacks take that scheme's branch.
 */
export function createColorSchemeWrapper(mode: ColorSchemeMode) {
  const theme = createAppTheme();
  return function ColorSchemeWrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider
        theme={theme}
        defaultMode={mode}
        colorSchemeNode={null}
        storageManager={null}
        noSsr
        forceThemeRerender
      >
        {children}
      </ThemeProvider>
    );
  };
}

/** Renders `ui` under the app theme in `mode` (light or dark). */
export function renderInColorScheme(
  ui: ReactElement,
  mode: ColorSchemeMode,
  options?: Omit<RenderOptions, 'wrapper'>
) {
  return render(ui, { wrapper: createColorSchemeWrapper(mode), ...options });
}
