import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { render, type RenderOptions } from '@testing-library/react';
import { createAppTheme } from '@/theme/theme';

export type ColorSchemeMode = 'light' | 'dark';

/**
 * The app theme pinned to one color scheme, with the switch of `byScheme` that `globals.css`
 * sets for it.
 */
export function createColorSchemeWrapper(mode: ColorSchemeMode) {
  const theme = createAppTheme();
  const switchOff = { [`--scheme-${mode === 'light' ? 'dark' : 'light'}`]: ' ' } as CSSProperties;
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
        <div style={switchOff}>{children}</div>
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
