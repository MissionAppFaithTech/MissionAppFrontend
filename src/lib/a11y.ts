/**
 * Hides content visually but keeps it for screen readers (canonical recipe:
 * 1px box clipped with `clip-path: inset(50%)`). Pixel strings: in MUI `sx`, a
 * bare 1 means 100%.
 */
export const visuallyHiddenSx = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  margin: '-1px',
  padding: 0,
  border: 0,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
} as const;

/** True when the OS asks for less motion or the user turned on "Reduzir movimento". */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    document.documentElement.dataset.a11yReduceMotion === 'true' ||
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

/**
 * In-page navigation that works for every user: scrolls without animation when
 * motion is reduced (WCAG 2.3.3) and moves keyboard focus to the target, so the
 * next Tab continues from the section instead of the link (WCAG 2.4.3). Returns
 * false when the target does not exist (the caller can let the link navigate).
 */
export function scrollToSection(
  target: string | HTMLElement | null,
  { block = 'start' }: { block?: ScrollLogicalPosition } = {}
): boolean {
  const element = typeof target === 'string' ? document.getElementById(target) : target;
  if (!element) return false;
  element.scrollIntoView?.({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block });
  // Sections are not focusable by default; -1 keeps them out of the Tab order.
  if (element.tabIndex < 0 && !element.hasAttribute('tabindex')) {
    element.setAttribute('tabindex', '-1');
  }
  element.focus({ preventScroll: true });
  return true;
}

/** Scrolls to the top of the page, respecting reduced motion. */
export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
