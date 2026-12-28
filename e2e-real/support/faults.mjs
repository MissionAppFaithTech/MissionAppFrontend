/**
 * TCP proxies in front of the API and of its session writer, so that a spec can cut a
 * real service and bring it back with its data. `start-backend.mjs` runs them and the
 * specs control them over HTTP.
 */
import { createServer as createHttpServer } from 'node:http';
import { connect, createServer } from 'node:net';

const base = Number(process.env.E2E_REAL_API_PORT ?? '3334');
export const CONTROL_PORT = base + 2;
export const API_PROXY_PORT = base + 3;
export const WRITER_PROXY_PORT = base + 4;
export const STORAGE_HTTPS_PORT = base + 5;

/** Forwards to `target`; `refuse()` behaves like a stopped service. */
function proxy(port, target) {
  const sockets = new Set();
  let server = null;
  const listen = () =>
    new Promise((resolve) => {
      server = createServer((client) => {
        const upstream = connect(target);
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
          from.pipe(to);
        }
      }).listen(port, '127.0.0.1', resolve);
    });
  const refuse = () =>
    new Promise((resolve) => {
      if (!server) return resolve();
      server.close(() => resolve());
      server = null;
      for (const socket of sockets) socket.destroy();
    });
  return { restore: () => (server ? Promise.resolve() : listen()), refuse };
}

/** Starts both proxies and the control endpoint: `POST /<api|writer>/<refuse|restore>`. */
export async function startFaultProxies({ api, writer }) {
  const proxies = { api: proxy(API_PROXY_PORT, api), writer: proxy(WRITER_PROXY_PORT, writer) };
  await proxies.api.restore();
  await proxies.writer.restore();
  const routes = Object.entries(proxies).flatMap(([name, { refuse, restore }]) => [
    { path: `/${name}/refuse`, run: refuse },
    { path: `/${name}/restore`, run: restore },
  ]);
  createHttpServer(async (request, response) => {
    const route = routes.find(({ path }) => request.method === 'POST' && path === request.url);
    if (route) await route.run();
    response.writeHead(route ? 204 : 404).end();
  }).listen(CONTROL_PORT, '127.0.0.1');
}

/** Cuts or restores a service. */
export async function fault(name, action) {
  const response = await fetch(`http://127.0.0.1:${CONTROL_PORT}/${name}/${action}`, {
    method: 'POST',
  });
  if (!response.ok) throw new Error(`fault proxy: ${name}/${action} answered ${response.status}`);
}
