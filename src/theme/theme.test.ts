import { createTheme, type Theme } from '@mui/material/styles';
import { describe, expect, it } from 'vitest';
import { BUTTON_BORDER_RADIUS, createAppTheme, v } from './theme';

type StyleFn = (props: { theme: Theme; ownerState: Record<string, unknown> }) => unknown;
type Overrides = {
  styleOverrides?: Record<string, unknown>;
  variants?: { props: unknown; style: unknown }[];
};

const theme = createAppTheme();
const components = theme.components as unknown as Record<string, Overrides>;
const DARK = '*:where(.dark) &';
const MOBILE = '@media (max-width:600px)';

/** Resolves a style slot the way MUI does: functions get the theme, arrays merge in order. */
function resolve(style: unknown): Record<string, unknown> {
  const value = typeof style === 'function' ? (style as StyleFn)({ theme, ownerState: {} }) : style;
  if (Array.isArray(value)) return Object.assign({}, ...value.map(resolve));
  return (value ?? {}) as Record<string, unknown>;
}

function slot(component: string, name: string) {
  return resolve(components[component].styleOverrides?.[name]);
}

function variant(component: string, props: Record<string, string>) {
  const match = components[component].variants?.find(
    (entry) => JSON.stringify(entry.props) === JSON.stringify(props)
  );
  if (!match) throw new Error(`No ${component} variant for ${JSON.stringify(props)}`);
  return resolve(match.style);
}

/** Every computed style function of the theme, labelled for the test report. */
const styleFunctions = Object.entries(components).flatMap(([component, config]) => [
  ...Object.entries(config.styleOverrides ?? {})
    .filter(([, style]) => typeof style === 'function')
    .map(([name, style]) => [`${component}.${name}`, style] as const),
  ...(config.variants ?? [])
    .filter((entry) => typeof entry.style === 'function')
    .map((entry) => [`${component} ${JSON.stringify(entry.props)}`, entry.style] as const),
]);

function bareCurrentColorPaths(value: unknown, path = ''): string[] {
  if (value === 'currentColor') return [path];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) =>
    bareCurrentColorPaths(child, `${path}/${key}`)
  );
}

describe('createAppTheme component overrides', () => {
  it.each(styleFunctions)('%s only references palette keys that exist', (_label, style) => {
    // `v()` falls back to a bare `currentColor` when a palette path is missing.
    expect(bareCurrentColorPaths(resolve(style))).toEqual([]);
  });

  it('gives every ButtonBase control the shared focus ring on keyboard focus', () => {
    expect(slot('MuiButtonBase', 'root')).toEqual({
      '&:focus-visible, &.Mui-focusVisible': {
        outline: expect.stringContaining('2px solid var(--mui-palette-action2-focusRing'),
        outlineOffset: '2px',
      },
    });
  });

  it('keeps buttons as 10px rounded rectangles with a 44px touch target on phones', () => {
    expect(slot('MuiButton', 'root')).toMatchObject({
      textTransform: 'none',
      borderRadius: BUTTON_BORDER_RADIUS,
      minHeight: 38,
      [MOBILE]: { minHeight: 44 },
    });
    expect(BUTTON_BORDER_RADIUS).toBe('10px');
  });

  it('gives icon buttons and outlined fields a 44px touch target on phones', () => {
    expect(slot('MuiIconButton', 'root')).toMatchObject({
      [MOBILE]: { minWidth: 44, minHeight: 44 },
    });
    expect(slot('MuiOutlinedInput', 'root')).toMatchObject({ [MOBILE]: { minHeight: 44 } });
  });

  it('restyles the primary buttons only under the dark color scheme', () => {
    expect(variant('MuiButton', { color: 'primary', variant: 'contained' })).toEqual({
      [DARK]: expect.objectContaining({
        backgroundColor: expect.stringContaining('--mui-palette-action2-fill'),
      }),
    });
    expect(variant('MuiButton', { color: 'primary', variant: 'text' })).toEqual({
      [DARK]: expect.objectContaining({
        color: expect.stringContaining('--mui-palette-connection-main'),
      }),
    });
  });

  it('keeps outlined and mission buttons styled in light mode with a dark refinement', () => {
    expect(variant('MuiButton', { color: 'primary', variant: 'outlined' })).toMatchObject({
      borderColor: expect.stringContaining('--mui-palette-primary-main'),
      [DARK]: { borderColor: expect.stringContaining('--mui-palette-action2-borderStrong') },
    });
    expect(variant('MuiButton', { color: 'mission', variant: 'contained' })).toMatchObject({
      backgroundColor: expect.stringContaining('--mui-palette-mission-main'),
      [DARK]: { '&:hover': expect.objectContaining({ boxShadow: 'none' }) },
    });
  });

  it.each([
    ['MuiDialog', 'paper'],
    ['MuiDrawer', 'paper'],
    ['MuiMenu', 'paper'],
    ['MuiPopover', 'paper'],
  ])('raises %s surfaces to the second dark surface', (component, name) => {
    expect(slot(component, name)).toEqual({
      [DARK]: expect.objectContaining({
        backgroundColor: expect.stringContaining('--mui-palette-action2-surface2'),
        backgroundImage: 'none',
      }),
    });
  });

  it.each([
    ['MuiTab', 'root'],
    ['MuiLinearProgress', 'root'],
    ['MuiInputLabel', 'root'],
    ['MuiCard', 'root'],
    ['MuiLink', 'root'],
  ])('leaves %s with the light defaults and adjusts it in dark mode only', (component, name) => {
    expect(Object.keys(slot(component, name))).toEqual([DARK]);
  });

  it('dims only the placeholder of dark fields and keeps autofill readable in both schemes', () => {
    const input = slot('MuiOutlinedInput', 'input');
    expect(input['&::placeholder']).toBeUndefined();
    expect(input[DARK]).toMatchObject({ '&::placeholder': { color: '#94A3B8', opacity: 1 } });
    expect(Object.keys(input)).toContain(
      '&:-webkit-autofill, &:-webkit-autofill:hover, &:-webkit-autofill:focus, &:-webkit-autofill:active'
    );
  });

  it('gives helper text and text fields their compact size and field background', () => {
    expect(slot('MuiFormHelperText', 'root')).toMatchObject({
      fontSize: '0.75rem',
      marginTop: 4,
      [DARK]: expect.any(Object),
    });
    expect(slot('MuiTextField', 'root')).toEqual({
      '& .MuiOutlinedInput-root': {
        backgroundColor: expect.stringContaining('--mui-palette-action2-fieldBg'),
      },
    });
  });

  it('pairs every standard alert color with an icon color and a dark variant', () => {
    const alert = slot('MuiAlert', 'root');
    for (const severity of ['Error', 'Warning', 'Info', 'Success']) {
      expect(alert[`&.MuiAlert-standard${severity}`]).toMatchObject({
        '& .MuiAlert-icon': { color: expect.any(String) },
        [DARK]: expect.objectContaining({ border: expect.stringContaining('1.5px solid') }),
      });
    }
    expect(variant('MuiAlert', { variant: 'filled', severity: 'success' })).toMatchObject({
      backgroundColor: expect.stringContaining('--mui-palette-brandFill-main'),
      [DARK]: expect.objectContaining({ boxShadow: 'var(--app-shadow-overlay)' }),
    });
  });
});

describe('v', () => {
  it('reads a palette value as its CSS variable on the app theme', () => {
    expect(v(theme, 'palette.primary.main')).toMatch(/^var\(--mui-palette-primary-main/);
  });

  it('reads the plain value on a theme without CSS variables', () => {
    expect(v(createTheme(), 'palette.primary.main')).toBe('#1976d2');
  });

  it('falls back when the palette key is missing', () => {
    expect(v(createTheme(), 'palette.action2.focusRing')).toBe('currentColor');
    expect(v(theme, 'palette.nothing.here', 'transparent')).toBe('transparent');
  });
});
