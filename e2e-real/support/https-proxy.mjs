/**
 * HTTPS on localhost, as in production: session cookies are `Secure`, and WebKit refuses
 * both those cookies over plain HTTP and plain HTTP files inside an HTTPS page. The
 * certificate is made for one run and only its processes trust it.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';

const files = (folder) => ({
  keyFile: path.join(folder, 'key.pem'),
  certFile: path.join(folder, 'cert.pem'),
});

/** Makes the run's certificate and returns its folder. */
export function makeCertificate() {
  const folder = mkdtempSync(path.join(tmpdir(), 'e2e-https-'));
  const { keyFile, certFile } = files(folder);
  execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
      ...['-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'],
      ...['-keyout', keyFile, '-out', certFile],
    ],
    { stdio: 'ignore' }
  );
  return folder;
}

export const certificateFile = () => files(process.env.E2E_CERTIFICATE_DIR).certFile;

/** Serves `https://localhost:<port>` from an HTTP service, keeping the `Host` header. */
export function startHttpsProxy(port, target) {
  const { keyFile, certFile } = files(process.env.E2E_CERTIFICATE_DIR);
  const credentials = { key: readFileSync(keyFile), cert: readFileSync(certFile) };
  return new Promise((resolve) => {
    createServer(credentials, (request, response) => {
      const upstream = httpRequest(
        {
          ...target,
          method: request.method,
          path: request.url,
          headers: { ...request.headers, 'x-forwarded-proto': 'https' },
        },
        (answer) => {
          response.writeHead(answer.statusCode, answer.rawHeaders);
          answer.pipe(response);
        }
      );
      upstream.on('error', () => response.destroy());
      response.on('close', () => upstream.destroy());
      request.pipe(upstream);
    }).listen(port, 'localhost', () => resolve());
  });
}
