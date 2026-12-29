import { readFileSync } from 'node:fs';
import path from 'node:path';

const cache = new Map<string, string>();

/** A file that `pnpm build` left in `.next`, read once. */
export function buildFile(name: string): string {
  const known = cache.get(name);
  if (known !== undefined) return known;
  const text = readFileSync(path.join(process.cwd(), '.next', name), 'utf8');
  cache.set(name, text);
  return text;
}

export function buildVersion(): string {
  return process.env.NODE_ENV === 'development' ? 'development' : buildFile('BUILD_ID').trim();
}
