import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fingerprintPages } from '../../../scripts/prepared-pages.mjs';

const PAGE = `<html><head><style data-emotion="css">.a{color:red}</style>
<script src="/_next/static/a.js" async=""></script><script>first()</script>
<script type="application/ld+json">{"name":"Mission App"}</script></head>
<body><script id="_R_">self.__next_f.push([1,"a \\u003c b"])</script><script>first()</script></body></html>`;

function build(files: Record<string, string>) {
  const folder = mkdtempSync(path.join(tmpdir(), 'prepared-'));
  for (const [name, html] of Object.entries(files)) writeFileSync(path.join(folder, name), html);
  return folder;
}
const OURS = { 'index.html': PAGE, 'missionary-council.html': PAGE };
const sha256 = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

describe('fingerprints of the pages built in advance', () => {
  it('takes each script that runs and each style once, and nothing else', () => {
    const pages = fingerprintPages(build(OURS));
    expect(Object.keys(pages)).toEqual(['/', '/missionary-council']);
    expect(pages['/']).toEqual({
      scripts: [sha256('first()'), sha256('self.__next_f.push([1,"a \\u003c b"])')],
      styles: [sha256('.a{color:red}')],
    });
  });

  it('stops the build when another page is built in advance, since people may write in it', () => {
    expect(() => fingerprintPages(build({ ...OURS, 'explore.html': PAGE }))).toThrow('explore');
  });

  it('ignores the empty files of the pages built on each visit', () => {
    expect(() => fingerprintPages(build({ ...OURS, 'login.html': '' }))).not.toThrow();
  });

  it('stops the build when one of the two is no longer built in advance', () => {
    expect(() => fingerprintPages(build({ ...OURS, 'index.html': '' }))).toThrow('index');
  });

  it('stops the build when a script handler sits in the page, which no fingerprint covers', () => {
    const page = PAGE.replace('<body>', '<body onload="first()">');
    expect(() => fingerprintPages(build({ ...OURS, 'index.html': page }))).toThrow('onload');
  });
});
