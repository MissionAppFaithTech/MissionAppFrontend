import { renderToString } from 'react-dom/server';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_A11Y_PREFERENCES, useA11yPreferencesStore } from '@/stores/a11yPreferencesStore';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

/** A `matchMedia` whose answer the test can flip, notifying its listeners. */
function controllableMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const media = {
    get matches() {
      return matches;
    },
    addEventListener: vi.fn((_type: string, listener: () => void) => listeners.add(listener)),
    removeEventListener: vi.fn((_type: string, listener: () => void) => listeners.delete(listener)),
  };
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media)
  );
  return {
    media,
    set(next: boolean) {
      matches = next;
      listeners.forEach((listener) => listener());
    },
  };
}

function ReducedMotionProbe() {
  return <p>{usePrefersReducedMotion() ? 'reduzido' : 'normal'}</p>;
}

describe('usePrefersReducedMotion', () => {
  beforeEach(() => {
    useA11yPreferencesStore.setState({ ...DEFAULT_A11Y_PREFERENCES });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the operating system setting as it changes', () => {
    const system = controllableMatchMedia(false);
    const { result, unmount } = renderHook(() => usePrefersReducedMotion());
    expect(result.current).toBe(false);

    act(() => system.set(true));
    expect(result.current).toBe(true);

    unmount();
    expect(system.media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('honors the in-app "Reduzir movimento" preference when the system allows motion', () => {
    controllableMatchMedia(false);
    const { result } = renderHook(() => usePrefersReducedMotion());

    act(() => useA11yPreferencesStore.setState({ reduceMotion: true }));

    expect(result.current).toBe(true);
  });

  it('allows motion in browsers without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined);

    const { result } = renderHook(() => usePrefersReducedMotion());

    expect(result.current).toBe(false);
  });

  it('allows motion while rendering on the server', () => {
    controllableMatchMedia(true);

    expect(renderToString(<ReducedMotionProbe />)).toContain('normal');
  });
});
