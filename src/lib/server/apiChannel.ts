import { X509Certificate, createPrivateKey } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { Agent, fetch as fetchWithAgent, type RequestInit as AgentRequestInit } from 'undici';

/** The certificates are replaced every few weeks; a minute is soon enough to notice. */
const LOOK_AGAIN_MS = 60_000;

const SETTINGS = ['API_CLIENT_CERT_FILE', 'API_CLIENT_KEY_FILE', 'API_CA_FILE'] as const;

type Channel = { version: string; lookedAt: number; agent: Agent };
let channel: Channel | undefined;

/** The three files, or `null` when none is set: development, without certificates. */
function configuredFiles(): string[] | null {
  const files = SETTINGS.map((name) => process.env[name] ?? '');
  if (files.every((path) => !path)) return null;
  const missing = SETTINGS.filter((_, index) => !files[index]);
  if (missing.length > 0) {
    throw new Error(`Missing for the certificate of the site: ${missing.join(', ')}`);
  }
  return files;
}

const versionOf = (files: string[]) => files.map((path) => statSync(path).mtimeMs).join();

function open([certFile, keyFile, caFile]: string[]): Agent {
  const [cert, key, ca] = [certFile, keyFile, caFile].map((path) => readFileSync(path));
  // While they are being replaced, the certificate and the key may not match yet.
  if (!new X509Certificate(cert).checkPrivateKey(createPrivateKey(key))) {
    throw new Error('The certificate and the key of the site do not match');
  }
  return new Agent({ connect: { cert, key, ca, minVersion: 'TLSv1.3' } });
}

/** The connections of the certificate in use; the old ones finish what they were doing. */
function currentAgent(files: string[]): Agent {
  const now = Date.now();
  const inUse = channel;
  if (inUse && now - inUse.lookedAt < LOOK_AGAIN_MS) return inUse.agent;
  try {
    const version = versionOf(files);
    if (inUse?.version === version) {
      inUse.lookedAt = now;
      return inUse.agent;
    }
    const agent = open(files);
    void inUse?.agent.close();
    channel = { version, lookedAt: now, agent };
    return agent;
  } catch (error) {
    if (!inUse) throw error;
    inUse.lookedAt = now;
    console.error(
      JSON.stringify({ event: 'api_certificate_unreadable', message: (error as Error).message })
    );
    return inUse.agent;
  }
}

/**
 * `fetch` to the API. In production it goes through the private channel: this server shows its
 * certificate and only talks to an API with the right name, from our own authority (backend
 * ADR-0052). Without the settings, in development, it is the ordinary `fetch`.
 */
export async function apiFetch(url: string, init?: RequestInit): Promise<Response> {
  const files = configuredFiles();
  if (!files) return fetch(url, init);
  const response = await fetchWithAgent(url, {
    ...(init as AgentRequestInit | undefined),
    dispatcher: currentAgent(files),
    redirect: 'error',
  });
  return response as unknown as Response;
}
