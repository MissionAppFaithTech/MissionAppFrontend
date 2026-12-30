/**
 * TCP proxies in front of the API, of its session writer and of the store of one-time
 * numbers, so that a spec can cut a real service and bring it back with its data, or lose
 * one answer on the way. `start-backend.mjs` runs them and the
 * specs control them over HTTP.
 */
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer } from 'node:net';

const base = Number(process.env.E2E_REAL_API_PORT ?? '3334');
export const CONTROL_PORT = base + 2;
export const API_PROXY_PORT = base + 3;
export const WRITER_PROXY_PORT = base + 4;
export const STORAGE_HTTPS_PORT = base + 5;
export const REPLAY_PROXY_PORT = base + 6;

/**
 * Forwards to `target`. `refuse()` behaves like a stopped service, and `lose()` lets the
 * next request arrive and cuts the connection instead of bringing its answer. Only the
 * answer to a request that matches `worthLosing` is lost, never one to a health check.
 */
function proxy(port, target, worthLosing = /^/) {
  const sockets = new Set();
  let server = null;
  let losing = false;
  const listen = () =>
    new Promise((resolve) => {
      server = createServer((client) => {
        const upstream = connect(target);
        let asked = false;
        client.on('data', (request) => {
          asked ||= losing && worthLosing.test(String(request));
        });
        for (const [from, to] of [
          [client, upstream],
          [upstream, client],
        ]) {
          sockets.add(from);
          from.on('error', () => to.destroy());
          from.on('close', () => {
            sockets.delete(from);
            to.destroy();
          });
          if (from === client) from.pipe(to);
        }
        upstream.on('data', (answer) => {
          if (asked) {
            losing = asked = false;
            client.destroy();
          } else if (!client.write(answer)) {
            upstream.pause();
            client.once('drain', () => upstream.resume());
          }
        });
      }).listen(port, '127.0.0.1', resolve);
    });
  const refuse = () =>
    new Promise((resolve) => {
      if (!server) return resolve();
      server.close(() => resolve());
      server = null;
      for (const socket of sockets) socket.destroy();
    });
  const lose = async () => {
    losing = true;
  };
  return { restore: () => (server ? Promise.resolve() : listen()), refuse, lose };
}

/** Starts the proxies and the control endpoint: `POST /<service>/<refuse|restore|lose>`. */
export async function startFaultProxies({ api, writer, replay }) {
  const proxies = {
    api: proxy(API_PROXY_PORT, api),
    writer: proxy(WRITER_PROXY_PORT, writer, /eval/i),
    replay: proxy(REPLAY_PROXY_PORT, replay),
  };
  for (const { restore } of Object.values(proxies)) await restore();
  const routes = Object.entries(proxies).flatMap(([name, { refuse, restore, lose }]) => [
    { path: `/${name}/refuse`, run: refuse },
    { path: `/${name}/restore`, run: restore },
    { path: `/${name}/lose`, run: lose },
  ]);
  createHttpServer(async (request, response) => {
    const route = routes.find(({ path }) => request.method === 'POST' && path === request.url);
    if (route) await route.run();
    response.writeHead(route ? 204 : 404).end();
  }).listen(CONTROL_PORT, '127.0.0.1');
}

/** Cuts or restores a service, or loses its next answer. */
export async function fault(name, action) {
  const response = await fetch(`http://127.0.0.1:${CONTROL_PORT}/${name}/${action}`, {
    method: 'POST',
  });
  if (!response.ok) throw new Error(`fault proxy: ${name}/${action} answered ${response.status}`);
}
