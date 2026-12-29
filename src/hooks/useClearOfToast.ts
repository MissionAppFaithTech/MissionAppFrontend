'use client';

import { useEffect, useRef, type RefObject } from 'react';

const GAP_PX = 16;

const overlap = (a: DOMRect, b: DOMRect) =>
  a.top < b.bottom && a.bottom > b.top && a.left < b.right && a.right > b.left;

/**
 * The control the person used last. `document.activeElement` cannot tell: a button that is
 * loading is disabled and loses the focus, and Safari does not focus a clicked button.
 */
function useLastPressed(): RefObject<Element | null> {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    // Enter and Space also fire `click`, and Enter in a field clicks the submit button.
    const remember = (event: MouseEvent) => {
      if (event.target instanceof Element) last.current = event.target.closest('button, a');
    };
    document.addEventListener('click', remember, { capture: true });
    return () => document.removeEventListener('click', remember, { capture: true });
  }, []);
  return last;
}

/**
 * An error stays on screen until it is closed, so it must not hide the button that has to
 * be pressed again (WCAG 2.4.11). While the toast is open its height is reserved for
 * whatever scrolls into view, and the control the person just used moves out from under it.
 *
 * @param messageId Changes with each message; `undefined` when there is none.
 */
export function useClearOfToast(toast: RefObject<HTMLElement | null>, messageId?: number) {
  const pressed = useLastPressed();

  useEffect(() => {
    if (messageId === undefined || !toast.current) return;
    const area = toast.current.getBoundingClientRect();
    const page = document.documentElement;
    const reserved = `${window.innerHeight - area.top + GAP_PX}px`;
    page.style.scrollPaddingBottom = reserved;
    // At the end of the page there is nothing left to scroll: make room for the last button.
    page.style.paddingBottom = reserved;
    const control = pressed.current;
    if (control?.isConnected && overlap(control.getBoundingClientRect(), area)) {
      control.scrollIntoView({ block: 'nearest' });
    }
    return () => {
      page.style.scrollPaddingBottom = '';
      page.style.paddingBottom = '';
    };
  }, [toast, messageId, pressed]);
}
