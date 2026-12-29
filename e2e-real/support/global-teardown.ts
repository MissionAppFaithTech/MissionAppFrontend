import { rmSync } from 'node:fs';
import { dropDatabase, dropReplayUser, dropSearchIndexes, flushRedis } from './stack.mjs';

/** Leaves nothing behind: drops `app_e2e`, the `e2e_` indexes and the suite's Redis db. */
export default async function globalTeardown() {
  dropDatabase();
  await dropSearchIndexes();
  flushRedis();
  dropReplayUser();
  rmSync(process.env.E2E_CERTIFICATE_DIR ?? '', { recursive: true, force: true });
}
