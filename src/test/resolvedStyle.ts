type StyleProperty = 'color' | 'backgroundColor';

/**
 * What `getComputedStyle` reports for `value` (e.g. `var(--mui-palette-primary-main)`) on
 * `property`. jsdom resolves CSS custom properties, so a test asserting that an element uses a
 * theme token compares its computed style with the same token resolved on a probe element
 * placed next to it (same document, same inherited variables).
 */
export function resolvedStyle(property: StyleProperty, value: string, near?: Element): string {
  const probe = document.createElement('span');
  probe.style[property] = value;
  (near?.parentElement ?? document.body).appendChild(probe);
  try {
    return getComputedStyle(probe)[property];
  } finally {
    probe.remove();
  }
}
