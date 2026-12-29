/**
 * Note that a renewal was sent and its result is unknown (ADR-0012). Shared by the tabs
 * and kept after a reload; it is not a secret and authorizes nothing.
 */
export type RenewalMark = {
  contextId: string;
  generation: number;
  /** UTC seconds. */
  start: number;
  pending: true;
  /** The one automatic retry was used: from now on only the person tries again. */
  retryUsed: boolean;
};

const KEY = 'ma:renewal-attempt';

/** Used when the browser blocks `localStorage`; still protects this tab. */
let inMemory: string | null = null;

function parse(text: string | null): RenewalMark | null {
  try {
    const mark = JSON.parse(text ?? 'null') as RenewalMark | null;
    return mark?.pending ? mark : null;
  } catch {
    return null;
  }
}

export function readMark(): RenewalMark | null {
  try {
    return parse(localStorage.getItem(KEY) ?? inMemory);
  } catch {
    return parse(inMemory);
  }
}

export function writeMark(mark: RenewalMark | null) {
  inMemory = mark && JSON.stringify(mark);
  try {
    if (inMemory === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, inMemory);
  } catch {
    // Blocked storage: the copy in memory remains.
  }
}
