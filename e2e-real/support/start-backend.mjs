/**
 * `webServer` of the `e2e-real` suite: resets `app_e2e` (migrations + seeds)
 * and serves the backend on its own port together with its queue workers
 * (`node ace queue:workers`, every queue): without them uploads stay
 * `PROCESSING` and nothing queued ever runs. The database is dropped by the
 * global teardown.
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { STORAGE_HTTPS_PORT, startFaultProxies } from './faults.mjs';
import { startHttpsProxy } from './https-proxy.mjs';
import {
  BACKEND_DIR,
  BACKEND_PORT,
  backendEnv,
  createReplayUser,
  resetDatabase,
  secondsUntilSignedRequests,
  mainStoreAddress,
  storageAddress,
  writerAddress,
} from './stack.mjs';

resetDatabase();
createReplayUser(process.env.E2E_REPLAY_PASSWORD);
await sleep(secondsUntilSignedRequests() * 1_000);
await startFaultProxies({
  api: { host: '127.0.0.1', port: Number(BACKEND_PORT) },
  writer: writerAddress(),
  replay: mainStoreAddress(),
});
await startHttpsProxy(STORAGE_HTTPS_PORT, storageAddress());

const ace = (...args) =>
  spawn('node', ['ace', ...args], { cwd: BACKEND_DIR, env: backendEnv(), stdio: 'inherit' });

const server = ace('serve', '--no-clear');
const workers = ace('queue:workers');
const processes = [server, workers];

/** The backend and its workers live and die together. */
function stop(signal = 'SIGTERM') {
  for (const child of processes) child.kill(signal);
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop(signal));
}
for (const child of processes) {
  child.on('exit', (code) => {
    stop();
    process.exit(code ?? 0);
  });
}
