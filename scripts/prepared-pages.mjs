import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'cheerio';

/**
 * Last step of `pnpm build` (ADR-0011): takes the fingerprint of every script and style of
 * the pages built in advance, for `src/lib/security/contentPolicy.ts` to approve.
 *
 * Only pages whose text we write ourselves may be here. A fingerprint approves whatever the
 * HTML holds, so a page with people's text would approve theirs too.
 */
const PAGES = { '/': 'index', '/missionary-council': 'missionary-council' };
/** Next.js' own error pages: they open under the one-time code and are not listed. */
const FRAMEWORK_PAGES = ['_not-found', '_global-error'];

const fingerprint = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const unique = (list) => [...new Set(list)];

function fingerprintsOf(name, html) {
  const $ = load(html);
  const textOf = (selector) =>
    $(selector)
      .toArray()
      .map((element) => $(element).text());
  const handler = $('*')
    .toArray()
    .flatMap((element) => Object.keys(element.attribs ?? {}))
    .find((attribute) => attribute.startsWith('on'));
  if (handler) throw new Error(`${name}: remove the ${handler} attribute, the rules block it.`);
  return {
    scripts: unique(textOf('script:not([src]):not([type^="application/"])').map(fingerprint)),
    styles: unique(textOf('style').map(fingerprint)),
  };
}

/** Reads `.next/server/app` and returns the fingerprints by address. */
export function fingerprintPages(folder) {
  const built = readdirSync(folder)
    .filter((file) => file.endsWith('.html'))
    .map((file) => ({
      name: file.slice(0, -'.html'.length),
      html: readFileSync(path.join(folder, file), 'utf8'),
    }))
    .filter(({ html }) => html.length > 0);

  const ours = Object.values(PAGES);
  const unexpected = built.find(({ name }) => ![...ours, ...FRAMEWORK_PAGES].includes(name));
  if (unexpected) {
    throw new Error(
      `${unexpected.name} is built in advance and is not in scripts/prepared-pages.mjs. ` +
        'Render it on each visit, or add it there if nobody but us writes its text (ADR-0011).'
    );
  }
  return Object.fromEntries(
    Object.entries(PAGES).map(([address, name]) => {
      const page = built.find((candidate) => candidate.name === name);
      if (!page) throw new Error(`${name} should be built in advance and was not (ADR-0011).`);
      return [address, fingerprintsOf(name, page.html)];
    })
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pages = fingerprintPages(path.join('.next', 'server', 'app'));
  writeFileSync(path.join('.next', 'prepared-pages.json'), JSON.stringify(pages));
  for (const [address, { scripts, styles }] of Object.entries(pages)) {
    console.log(`Prepared page ${address}: ${scripts.length} scripts, ${styles.length} styles`);
  }
}
