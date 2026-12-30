/** `primary.main`, `divider`: names that `sx` looks up in the palette. */
const PALETTE_NAME = /^(?:divider|[a-z]\w*(?:\.\w+)+)$/i;

const toCss = (value: string) =>
  PALETTE_NAME.test(value) ? `var(--mui-palette-${value.replaceAll('.', '-')})` : value;

/**
 * One value for each color scheme, chosen by CSS through the `.dark` class of the page. Use it
 * instead of reading `theme.palette.mode`: JavaScript only knows the scheme after the page is
 * drawn, so a dark page would start with light colors.
 *
 * Works for any property. The browser's own `light-dark()` takes only colors, and here
 * shadows and borders change too. `globals.css` empties the switch of the other scheme.
 *
 * @param light Any CSS value, or a name of the palette.
 * @param dark The same, for the dark scheme.
 * @example
 * <Box sx={{ color: byScheme('primary.main', 'common.white') }} />
 */
export function byScheme(light: string, dark: string): string {
  return `var(--scheme-light, ${toCss(light)}) var(--scheme-dark, ${toCss(dark)})`;
}
