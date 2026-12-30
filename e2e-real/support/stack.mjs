/**
 * Isolated real stack for the `e2e-real` suite: the MissionApp backend from the
 * sibling repo on its own port, database (`app_e2e`) and Redis db, so the
 * developer's servers (3000/3333) and the `app` database are never touched.
 *
 * Needs the backend infra up (`just up` in the backend repo: Postgres,
 * Dragonfly, MinIO, Elasticsearch) and the backend `.env`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { REPLAY_PROXY_PORT, STORAGE_HTTPS_PORT, WRITER_PROXY_PORT } from './faults.mjs';
import { certificateFile } from './https-proxy.mjs';

// NOTE: relative to the frontend root (Playwright and `pnpm` run from there);
// no `import.meta`, since Playwright loads this file as CommonJS
export const BACKEND_DIR = path.resolve(
  process.env.MISSIONAPP_BACKEND_DIR ?? path.join(process.cwd(), '../MissionAppBackend')
);
export const BACKEND_PORT = process.env.E2E_REAL_API_PORT ?? '3334';
export const FRONTEND_PORT = process.env.E2E_REAL_WEB_PORT ?? '3100';
export const E2E_DATABASE = 'app_e2e';
// NOTE: the queues live in this Redis db (dev uses 0, the backend tests 1) and
// the suite's own workers consume them (`start-backend.mjs`). E-mails are real
// jobs too: specs must only use undeliverable `.test` addresses.
export const E2E_REDIS_DB = '2';
// NOTE: the suite's own catalog search indexes (backend ADR-0042), so the dev
// indexes on the same Elasticsearch are never touched.
export const E2E_INDEX_PREFIX = 'e2e_';
const PG_CONTAINER = process.env.E2E_PG_CONTAINER ?? 'missionapp-pg';
const REDIS_CONTAINER = process.env.E2E_REDIS_CONTAINER ?? 'missionapp-dragonfly';

/** Values of the backend `.env` (no expansion; enough for user/password keys). */
export function backendEnvFile() {
  const values = {};
  for (const line of readFileSync(path.join(BACKEND_DIR, '.env'), 'utf8').split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

/** The backend `.env` overridden by the isolated port, database and Redis db. */
export function backendEnv() {
  return {
    ...process.env,
    PORT: BACKEND_PORT,
    DB_DATABASE: E2E_DATABASE,
    REDIS_DB: E2E_REDIS_DB,
    ELASTIC_INDEX_PREFIX: E2E_INDEX_PREFIX,
    // Through the proxy that a spec can cut (`faults.mjs`).
    REFRESH_WRITER_HOST: '127.0.0.1',
    REFRESH_WRITER_PORT: String(WRITER_PROXY_PORT),
    // The browser uploads to and reads from this address (`https-proxy.mjs`).
    S3_ENDPOINT: `https://localhost:${STORAGE_HTTPS_PORT}`,
    NODE_EXTRA_CA_CERTS: certificateFile(),
  };
}

/** Where the real storage listens. */
export function storageAddress() {
  const values = backendEnvFile();
  const endpoint = (values.S3_ENDPOINT ?? 'http://127.0.0.1:9000').replace(
    /\$\{(\w+)\}/g,
    (_, key) => values[key] ?? ''
  );
  const { hostname, port } = new URL(endpoint);
  return { host: hostname, port: Number(port || 80) };
}

const setting = (name, fallback) => process.env[name] ?? backendEnvFile()[name] ?? fallback;

/** Where the main Dragonfly listens. */
export function mainStoreAddress() {
  return {
    host: setting('REDIS_HOST', '127.0.0.1'),
    port: Number(setting('REDIS_PORT', '6379')),
  };
}

const REPLAY_USER = 'e2e-site';

/** Address of the one-time numbers, for a user that can do nothing else (ADR-0012). */
export const replayStoreUrl = (password) =>
  `redis://${REPLAY_USER}:${password}@127.0.0.1:${REPLAY_PROXY_PORT}`;

function inMainStore(...command) {
  const REDISCLI_AUTH = setting('REDIS_PASSWORD', '');
  // This `redis-cli` exits with 0 even when the command is refused.
  return execFileSync(
    'docker',
    ['exec', '-e', 'REDISCLI_AUTH', REDIS_CONTAINER, 'redis-cli', ...command],
    { encoding: 'utf8', env: { ...process.env, REDISCLI_AUTH } }
  ).trim();
}

export const dropReplayUser = () => inMainStore('ACL', 'DELUSER', REPLAY_USER);

export function createReplayUser(password) {
  dropReplayUser();
  const rules = ['ON', `>${password}`, '~ma:replay:*', '+SET', '+INFO'];
  const answer = inMainStore('ACL', 'SETUSER', REPLAY_USER, ...rules);
  if (answer !== 'OK') throw new Error(`main Dragonfly refused the site's user: ${answer}`);
}

/** Seconds until the site accepts signed requests: a store that has just started waits (ADR-0014). */
export function secondsUntilSignedRequests() {
  const uptime = /uptime_in_seconds:(\d+)/.exec(inMainStore('INFO', 'server'))?.[1];
  return Math.max(0, 66 - Number(uptime));
}

/** Where the real session writer listens. */
export function writerAddress() {
  return {
    host: setting('REFRESH_WRITER_HOST', '127.0.0.1'),
    port: Number(setting('REFRESH_WRITER_PORT', '6380')),
  };
}

export function psql(sql, database = 'postgres') {
  const { DB_USER = 'root' } = backendEnvFile();
  execFileSync(
    'docker',
    [
      'exec',
      PG_CONTAINER,
      'psql',
      '-U',
      DB_USER,
      '-d',
      database,
      '-v',
      'ON_ERROR_STOP=1',
      '-qc',
      sql,
    ],
    {
      stdio: 'inherit',
    }
  );
}

/** Runs a SQL query and returns the unaligned tuple-only stdout string. */
export function psqlQuery(sql, database = 'postgres') {
  const { DB_USER = 'root' } = backendEnvFile();
  return execFileSync(
    'docker',
    [
      'exec',
      PG_CONTAINER,
      'psql',
      '-U',
      DB_USER,
      '-d',
      database,
      '-v',
      'ON_ERROR_STOP=1',
      '-Atc',
      sql,
    ],
    {
      encoding: 'utf8',
    }
  ).trim();
}

/** Empties the suite's Redis db (queued jobs of the previous run). */
export function flushRedis() {
  const REDIS_PASSWORD = process.env.REDIS_PASSWORD ?? backendEnvFile().REDIS_PASSWORD ?? '';
  execFileSync(
    'docker',
    ['exec', '-e', 'REDISCLI_AUTH', REDIS_CONTAINER, 'redis-cli', '-n', E2E_REDIS_DB, 'FLUSHDB'],
    { stdio: 'ignore', env: { ...process.env, REDISCLI_AUTH: REDIS_PASSWORD } }
  );
}

/** Drops the suite's database, even with the backend still connected. */
export function dropDatabase() {
  psql(`DROP DATABASE IF EXISTS ${E2E_DATABASE} WITH (FORCE)`);
}

/** Deletes the suite's Elasticsearch indexes (`e2e_*`, behind their aliases). */
export async function dropSearchIndexes() {
  const values = backendEnvFile();
  // NOTE: expands the `${VAR}` references of the backend `.env` (ES_HOST, ES_PORT)
  const base = (values.ELASTIC_NODE ?? 'http://localhost:9200')
    .replace(/\$\{(\w+)\}/g, (_, key) => values[key] ?? '')
    .replace(/\/$/, '');
  const response = await fetch(`${base}/_cat/indices/${E2E_INDEX_PREFIX}*?h=index&format=json`);
  if (!response.ok) return;
  // NOTE: one by one; wildcard deletes are refused by default (destructive_requires_name)
  for (const { index } of await response.json()) {
    await fetch(`${base}/${index}`, { method: 'DELETE' });
  }
}

/**
 * Recreates the suite's database from the backend migrations and seeds, and
 * its catalog search indexes from that database.
 */
export function resetDatabase() {
  dropDatabase();
  psql(`CREATE DATABASE ${E2E_DATABASE}`);
  const ace = (...args) =>
    execFileSync('node', ['ace', ...args], {
      cwd: BACKEND_DIR,
      env: backendEnv(),
      stdio: 'inherit',
    });
  ace('migration:run', '--force');
  ace('db:seed');
  // Backend seeds create users only. Complete the two local missionary fixtures
  // in app_e2e so owner flows exercise actual missionary permissions and IDs.
  psql(
    `INSERT INTO missionaries (id, user_id, status, missionary_agency_id, created_at)
     SELECT uuidv7(), id, 'APPROVED',
       (SELECT id FROM missionary_agencies ORDER BY id LIMIT 1), NOW() FROM users
     WHERE username IN ('missionary_seed_1', 'missionary_seed_2')
       AND role = 'MISSIONARY'
     ON CONFLICT (user_id) DO NOTHING`,
    E2E_DATABASE
  );
  ace('search:reindex-catalogs');
  flushRedis();
}
