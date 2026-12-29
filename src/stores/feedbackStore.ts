import { create } from 'zustand';

export type FeedbackSeverity = 'success' | 'error' | 'info';

export type FeedbackMessage = {
  id: number;
  message: string;
  severity: FeedbackSeverity;
};

export interface FeedbackState {
  current: FeedbackMessage | null;
  /** Shows a toast that survives client-side navigation (rendered in the root providers). */
  notify: (message: string, severity?: FeedbackSeverity) => void;
  dismiss: () => void;
  /** Keeps the message on screen for the next page, when that is another document. */
  handOver: () => void;
  /** Shows the message that the previous document handed over, if any. */
  receive: () => void;
}

const HANDOVER_KEY = 'missionapp_feedback_v1';
/** The next page opens at once; a message older than this belongs to another visit. */
const HANDOVER_MAX_AGE_MS = 30_000;

let nextId = 1;

export const useFeedbackStore = create<FeedbackState>()((set, get) => ({
  current: null,
  notify: (message, severity = 'success') => set({ current: { id: nextId++, message, severity } }),
  dismiss: () => set({ current: null }),
  handOver: () => {
    const { current } = get();
    if (!current) return;
    try {
      const { message, severity } = current;
      const text = JSON.stringify({ message, severity, at: Date.now() });
      window.sessionStorage.setItem(HANDOVER_KEY, text);
    } catch {
      // Storage can be blocked (private mode): the message ends with this page.
    }
  },
  receive: () => {
    try {
      const text = window.sessionStorage.getItem(HANDOVER_KEY);
      if (!text) return;
      window.sessionStorage.removeItem(HANDOVER_KEY);
      const { message, severity, at } = JSON.parse(text) as Omit<FeedbackMessage, 'id'> & {
        at: number;
      };
      if (Date.now() - at < HANDOVER_MAX_AGE_MS) get().notify(message, severity);
    } catch {
      // Blocked storage or a damaged value: nothing to show.
    }
  },
}));
