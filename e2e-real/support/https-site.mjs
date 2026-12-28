/** `webServer` of the `e2e-real` suite: the site over HTTPS. */
import { startHttpsProxy } from './https-proxy.mjs';

const [port, target] = process.argv.slice(2).map(Number);
await startHttpsProxy(port, { host: 'localhost', port: target });
