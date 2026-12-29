import '@testing-library/jest-dom/vitest';
// jsdom has no IndexedDB, where the browser keeps its key (ADR-0012).
import 'fake-indexeddb/auto';
import { vi } from 'vitest';

// Resets every zustand store after each test (__mocks__/zustand.ts).
vi.mock('zustand');

// Server code runs in the real Node environment (`@vitest-environment node`), without a page.
if (typeof window !== 'undefined') {
  // Mock window.matchMedia for MUI Responsive & jsdom
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(), // deprecated
      removeListener: vi.fn(), // deprecated
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  // jsdom has no canvas (e.g. the campaign QR code PNG copy): no 2D context, no noise
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as unknown as HTMLCanvasElement['getContext'];

  // Mock IntersectionObserver for JSDOM
  class MockIntersectionObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  }
  Object.defineProperty(window, 'IntersectionObserver', {
    writable: true,
    configurable: true,
    value: MockIntersectionObserver,
  });
  Object.defineProperty(globalThis, 'IntersectionObserver', {
    writable: true,
    configurable: true,
    value: MockIntersectionObserver,
  });
}

// Mock Next.js navigation hooks
vi.mock('next/navigation', async () => {
  // Awaited: spreading the promise itself would drop every real export
  // (`notFound`, `redirect`, `unstable_rethrow`...).
  const actual = await vi.importActual<typeof import('next/navigation')>('next/navigation');
  // Stable across renders, like the real App Router instance (effects may depend on it).
  const router = {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  };
  return {
    ...actual,
    useRouter: () => router,
    usePathname: () => '/',
    useSearchParams: () => new URLSearchParams(),
    useParams: () => ({ username: '_SamiMendonca' }),
  };
});

// Mock Next.js fonts
vi.mock('next/font/google', () => ({
  DM_Sans: () => ({
    className: 'font-dm-sans',
    variable: '--font-dm-sans',
  }),
  Atkinson_Hyperlegible: () => ({
    className: 'font-readable',
    variable: '--font-readable',
  }),
}));

// Polyfill Range and Element getClientRects / getBoundingClientRect for ProseMirror & TipTap in JSDOM
if (typeof window !== 'undefined') {
  const mockDOMRect: DOMRect = {
    bottom: 0,
    height: 0,
    left: 0,
    right: 0,
    top: 0,
    width: 0,
    x: 0,
    y: 0,
    toJSON: () => '',
  };

  const createMockDOMRectList = (): DOMRectList => {
    const list = [mockDOMRect] as unknown as DOMRectList;
    list.item = (index: number) => (index === 0 ? mockDOMRect : null);
    return list;
  };

  Range.prototype.getClientRects = createMockDOMRectList;
  Range.prototype.getBoundingClientRect = () => mockDOMRect;
  Element.prototype.getClientRects = createMockDOMRectList;
}
