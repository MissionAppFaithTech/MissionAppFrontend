/**
 * Proves the site's image as a server would run it. Not part of `pnpm test`: it needs Docker.
 *
 *   docker build -t missionapp-site --build-arg NEXT_PUBLIC_SITE_URL=https://… \
 *     --build-arg NEXT_PUBLIC_SECURITY_ENVELOPE_KEY_PINS=… .
 *   node --test scripts/site-image.test.mjs
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { load } from 'cheerio';

const IMAGE = process.env.SITE_IMAGE ?? 'missionapp-site';
const NAME = `missionapp-site-${randomBytes(4).toString('hex')}`;

const docker = (...args) => execFileSync('docker', args, { stdio: 'pipe' }).toString().trim();
const outputOf = (...args) =>
  new Promise((resolve) => {
    execFile('docker', args, (_error, stdout, stderr) => resolve(stdout + stderr));
  });

const keyRing = () => JSON.stringify({ k1: randomBytes(32).toString('base64url') });
const SETTINGS = {
  // Nothing answers there: these pages must not need the API.
  API_URL: 'http://127.0.0.1:9',
  BFF_SHARED_SECRET: randomBytes(32).toString('hex'),
  SESSION_COOKIE_KEYS_JSON: keyRing(),
  SESSION_COOKIE_ACTIVE_KID: 'k1',
  SESSION_ACTION_KEYS_JSON: keyRing(),
  SESSION_ACTION_ACTIVE_KID: 'k1',
  REPLAY_STORE_URL: 'redis://127.0.0.1:9',
  MEDIA_ORIGINS: 'https://media.missionapp.localhost',
};

let address;
const scriptRules = (response) =>
  response.headers
    .get('content-security-policy')
    .split(';')
    .find((rule) => rule.trim().startsWith('script-src '));

before(async () => {
  // The same restrictions as on a server: read-only disk, except Next.js' cache, and no privileges.
  docker(
    ...['run', '-d', '--name', NAME, '-p', '127.0.0.1::3000', '--read-only', '--tmpfs', '/tmp'],
    ...['--tmpfs', '/app/.next/cache:uid=1000,gid=1000', '--cap-drop', 'ALL'],
    ...['--security-opt', 'no-new-privileges'],
    ...Object.entries(SETTINGS).flatMap((pair) => ['-e', pair.join('=')]),
    IMAGE
  );
  address = `http://${docker('port', NAME, '3000').split('\n')[0]}`;
  for (let attempt = 0; attempt < 100; attempt++) {
    const status = await fetch(address).then(
      (response) => response.status,
      () => undefined
    );
    if (status === 200) return;
    await sleep(200);
  }
  throw new Error(await outputOf('logs', NAME));
});

after(() => docker('rm', '-f', NAME));

test('carries no secrets, tests or tools, and does not run as root', async () => {
  const look = 'ls -a; command -v npm pnpm corepack yarn; id -u';
  const lines = (await outputOf('run', '--rm', IMAGE, 'sh', '-c', look))
    .split('\n')
    .filter(Boolean);

  assert.equal(lines.at(-1), '1000');
  assert.ok(lines.includes('server.js'));
  for (const name of lines)
    assert.doesNotMatch(name, /^\.env|\.pem$|\/(npm|pnpm|corepack|yarn)$|^e2e/);
});

test('the page prepared in the build approves every script it has', async () => {
  const response = await fetch(address);
  const rules = scriptRules(response);
  const $ = load(await response.text());

  const inline = $('script:not([src]):not([type^="application/"])').toArray();
  assert.ok(inline.length > 0);
  for (const script of inline) {
    const hash = createHash('sha256').update($(script).text()).digest('base64');
    assert.ok(rules.includes(`'sha256-${hash}'`), $(script).text().slice(0, 80));
  }
});

test('scripts, styles and pictures are served', async () => {
  const $ = load(await (await fetch(address)).text());
  const files = [
    $('script[src]').first().attr('src'),
    $('link[rel="stylesheet"]').first().attr('href'),
    '/llms.txt',
  ];
  for (const file of files) {
    const response = await fetch(new URL(file, address));
    assert.equal(response.status, 200, file);
  }
});

test('each visit to another page has its own one-time code', async () => {
  const codes = [];
  for (let visit = 0; visit < 2; visit++) {
    const response = await fetch(`${address}/login`);
    assert.equal(response.status, 200);
    codes.push(scriptRules(response).match(/'nonce-([^']+)'/)[1]);
    assert.ok((await response.text()).includes(codes.at(-1)));
  }
  assert.notEqual(codes[0], codes[1]);
});

test('says that signing in is unavailable instead of failing', async () => {
  const response = await fetch(`${address}/api/status`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).signIn, 'down');
});

test('nothing tried to write outside the cache, and it stops when asked', async () => {
  assert.doesNotMatch(await outputOf('logs', NAME), /EROFS|EACCES/);
  docker('stop', NAME);
  assert.match(docker('inspect', '-f', '{{.State.ExitCode}}', NAME), /^(0|143)$/);
});
