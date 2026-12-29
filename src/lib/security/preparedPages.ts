import { buildFile } from './buildFiles';

export type PageFingerprints = { scripts: string[]; styles: string[] };

let pages: Record<string, PageFingerprints> | undefined;

/**
 * Fingerprints of the pages built in advance (ADR-0011), which cannot carry the one-time
 * code. `scripts/prepared-pages.mjs` writes them at the end of `pnpm build`. Without the
 * file every script of those pages would be blocked, so the server fails instead.
 */
export function preparedPages(): Record<string, PageFingerprints> {
  // `next dev` renders every page on each visit, with its one-time code.
  if (process.env.NODE_ENV === 'development') return {};
  pages ??= JSON.parse(buildFile('prepared-pages.json')) as Record<string, PageFingerprints>;
  return pages;
}
