// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TLSSocket } from 'node:tls';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const folder = mkdtempSync(join(tmpdir(), 'site-channel-'));
const file = (name: string) => join(folder, name);
const openssl = (...args: string[]) => execFileSync('openssl', args, { stdio: 'pipe' });
const newKey = (name: string) =>
  openssl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', file(`${name}.key`));

function authority(name: string) {
  newKey(name);
  const subject = ['-subj', `/CN=${name}`, '-days', '2', '-out', file(`${name}.pem`)];
  openssl('req', '-x509', '-new', '-key', file(`${name}.key`), ...subject);
}

function issue(name: string, dns: string, by = 'ca') {
  newKey(name);
  openssl('req', '-new', '-key', file(`${name}.key`), '-subj', `/CN=${name}`, '-out', file('csr'));
  writeFileSync(file('ext'), `subjectAltName=DNS:${dns}\n`);
  const signer = ['-CA', file(`${by}.pem`), '-CAkey', file(`${by}.key`), '-CAcreateserial'];
  const output = ['-days', '1', '-extfile', file('ext'), '-out', file(`${name}.pem`)];
  openssl('x509', '-req', '-in', file('csr'), ...signer, ...output);
}

const servers: Server[] = [];

/** An API that accepts only our authority and says who called it. */
async function api(certificate: string) {
  const server = createServer(
    {
      cert: readFileSync(file(`${certificate}.pem`)),
      key: readFileSync(file(`${certificate}.key`)),
      ca: readFileSync(file('ca.pem')),
      requestCert: true,
      rejectUnauthorized: true,
    },
    (request, response) => {
      if (request.url === '/moved') {
        response.writeHead(307, { location: '/api/v1/feed' });
        return response.end();
      }
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString()));
      request.on('end', () => {
        const caller = (request.socket as TLSSocket).getPeerCertificate().subject.CN;
        response.writeHead(201, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ caller, body, method: request.method }));
      });
    }
  );
  server.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  servers.push(server);
  return `https://localhost:${(server.address() as AddressInfo).port}`;
}

/** The files the site uses now; a newer date tells that they were replaced. */
function install(certificate: string, seconds = 0) {
  for (const kind of ['pem', 'key']) {
    copyFileSync(file(`${certificate}.${kind}`), file(`used.${kind}`));
    const date = new Date(Date.now() + seconds * 1000);
    utimesSync(file(`used.${kind}`), date, date);
  }
}

/** A server that has just started: it knows no certificate yet. */
let apiFetch: typeof import('./apiChannel').apiFetch;

const callerOf = async (url: string) =>
  ((await (await apiFetch(url)).json()) as { caller: string }).caller;

beforeAll(() => {
  authority('ca');
  authority('other-ca');
  issue('api', 'localhost');
  issue('api-other-name', 'other.internal');
  issue('api-other-ca', 'localhost', 'other-ca');
  issue('site', 'site.internal');
  issue('site-next', 'site.internal');
});

beforeEach(async () => {
  vi.resetModules();
  ({ apiFetch } = await import('./apiChannel'));
  install('site');
  vi.stubEnv('API_CLIENT_CERT_FILE', file('used.pem'));
  vi.stubEnv('API_CLIENT_KEY_FILE', file('used.key'));
  vi.stubEnv('API_CA_FILE', file('ca.pem'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(() => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
});

describe('apiFetch', () => {
  it('without certificates (development) is the ordinary fetch', async () => {
    for (const name of ['API_CLIENT_CERT_FILE', 'API_CLIENT_KEY_FILE', 'API_CA_FILE'])
      vi.stubEnv(name, '');
    const answer = new Response('ok');
    const ordinary = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer);
    const init = { method: 'POST', body: '{}' };
    await expect(apiFetch('http://localhost:3333/x', init)).resolves.toBe(answer);
    expect(ordinary).toHaveBeenCalledExactlyOnceWith('http://localhost:3333/x', init);
  });

  it('shows the certificate of the site and sends the request as it is', async () => {
    const response = await apiFetch(`${await api('api')}/x`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: '{"a":1}',
      cache: 'no-store',
    });
    expect(response.status).toBe(201);
    expect(response.headers.get('content-type')).toBe('application/json');
    await expect(response.json()).resolves.toEqual({
      caller: 'site',
      body: '{"a":1}',
      method: 'PATCH',
    });
  });

  it.each(['api-other-name', 'api-other-ca'])('refuses to talk to %s', async (certificate) => {
    const url = await api(certificate);
    await expect(apiFetch(url)).rejects.toThrow();
  });

  it('never follows the API to another address', async () => {
    const url = await api('api');
    await expect(apiFetch(`${url}/moved`)).rejects.toThrow();
  });

  it('gives up when asked to', async () => {
    const url = await api('api');
    await expect(apiFetch(url, { signal: AbortSignal.abort() })).rejects.toThrow();
  });

  it('says which setting is missing instead of going without the certificate', async () => {
    const ordinary = vi.spyOn(globalThis, 'fetch');
    vi.stubEnv('API_CLIENT_KEY_FILE', '');
    vi.stubEnv('API_CA_FILE', '');
    await expect(apiFetch('https://localhost:1')).rejects.toThrow(
      'API_CLIENT_KEY_FILE, API_CA_FILE'
    );
    expect(ordinary).not.toHaveBeenCalled();
  });

  it('does not start with a certificate it cannot use', async () => {
    vi.stubEnv('API_CLIENT_CERT_FILE', file('nothing.pem'));
    await expect(apiFetch('https://localhost:1')).rejects.toThrow('ENOENT');
    vi.stubEnv('API_CLIENT_CERT_FILE', file('site-next.pem'));
    await expect(apiFetch('https://localhost:1')).rejects.toThrow('do not match');
  });

  it('keeps its connections while the certificate is the same', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const url = await api('api');
    const connected = vi.fn();
    servers.at(-1)!.on('secureConnection', connected);
    for (let minute = 0; minute < 6; minute++) {
      await callerOf(url);
      vi.setSystemTime(Date.now() + 60_000);
    }
    // The library may open a second one, but never one for each time the files are looked at.
    expect(connected.mock.calls.length).toBeLessThan(4);
  });

  it('takes a replaced certificate within a minute, without a restart', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const url = await api('api');
    await expect(callerOf(url)).resolves.toBe('site');
    install('site-next', 10);
    await expect(callerOf(url)).resolves.toBe('site');
    vi.setSystemTime(Date.now() + 60_000);
    await expect(callerOf(url)).resolves.toBe('site-next');
  });

  it('keeps the certificate that works when the new files are broken, and warns', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const warned = vi.spyOn(console, 'error').mockImplementation(() => {});
    const url = await api('api');
    await expect(callerOf(url)).resolves.toBe('site');
    writeFileSync(file('used.pem'), 'half a file');
    vi.setSystemTime(Date.now() + 60_000);
    for (let request = 0; request < 3; request++) await expect(callerOf(url)).resolves.toBe('site');
    // Once a minute, not once a request.
    expect(warned).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('api_certificate_unreadable')
    );
  });
});
