// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FOLDER = join(process.cwd(), '.github/workflows');
const files = readdirSync(FOLDER).map((file) => ({
  file,
  lines: readFileSync(join(FOLDER, file), 'utf8').split('\n'),
}));
const matching = (pattern: RegExp) =>
  files.flatMap(({ file, lines }) =>
    lines.filter((line) => pattern.test(line)).map((line) => `${file}: ${line.trim()}`)
  );

/** `owner/action@<full commit> # v1.2.3`: a tag can be moved to other code. */
const PINNED = /uses: [\w.-]+(?:\/[\w.-]+)+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/;

describe('GitHub Actions workflows', () => {
  it('pin every action to a full commit, with its version beside it', () => {
    expect(matching(/\buses:/).filter((line) => !PINNED.test(line))).toEqual([]);
  });

  it('pin every scanner image to what it contains', () => {
    const images = matching(/^\s*image:|SONAR_SCANNER_IMAGE:/);
    expect(images).not.toEqual([]);
    expect(images.filter((line) => !/@sha256:[0-9a-f]{64}/.test(line))).toEqual([]);
  });

  it('start each workflow without permissions, and give each job its own', () => {
    for (const { file, lines } of files) {
      expect(lines, file).toContain('permissions: {}');
      const jobs = lines.slice(lines.indexOf('jobs:') + 1).filter((l) => /^ {2}[\w-]+:$/.test(l));
      expect(jobs.length, file).toBeGreaterThan(0);
      expect(lines.filter((line) => line === '    permissions:').length, file).toBe(jobs.length);
    }
  });

  it('only read the repository: no job of the site writes to it', () => {
    const after = files.flatMap(({ file, lines }) =>
      lines.flatMap((line, at) =>
        line === '    permissions:'
          ? [`${file}: ${lines[at + 1].trim()}, ${lines[at + 2].trim()}`]
          : []
      )
    );
    expect(
      after.filter((entry) => !/: contents: read, (?!\w+: (?:read|write))/.test(entry))
    ).toEqual([]);
  });

  it('never run code from outside with the secrets of the repository', () => {
    expect(matching(/pull_request_target/)).toEqual([]);
  });

  it('never leave the token behind after a checkout', () => {
    expect(matching(/persist-credentials: false/)).toHaveLength(
      matching(/uses: actions\/checkout@/).length
    );
  });

  it('install only what the lockfile says', () => {
    const installs = matching(/\bpnpm (?:install|i)\b/);
    expect(installs).not.toEqual([]);
    expect(installs.filter((line) => !line.includes('--frozen-lockfile'))).toEqual([]);
  });
});
