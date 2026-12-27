import { authCookieOptions } from '@/lib/auth/cookies';

/**
 * Anonymous browser id (backend ADR-0047). It only feeds the API's per-browser
 * abuse limits: it never authorizes anything, says nothing about the person and
 * can be deleted at any time. `ma_device_id` still identifies the session's device.
 *
 * `__Host-` makes the browser refuse a value set by a subdomain or over HTTP, so
 * it needs `Secure`: development on plain HTTP uses the bare name.
 */
export const BROWSER_COOKIE = authCookieOptions.secure ? '__Host-ma-device' : 'ma-device';

/** Must match the backend (`app/utils/rate_limit_subject.ts`). */
const BROWSER_ID_HEADER = 'x-missionapp-browser-id';

const BROWSER_ID_BYTES = 32;
/** 32 random bytes in base64url, always 43 characters. */
const BROWSER_ID_PATTERN = /^[\w-]{43}$/;
const BROWSER_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export const browserCookieOptions = { ...authCookieOptions, maxAge: BROWSER_COOKIE_MAX_AGE };

type CookieReader = { get(name: string): { value: string } | undefined };

export function newBrowserId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(BROWSER_ID_BYTES));
  return Buffer.from(bytes).toString('base64url');
}

/** The stored id, when it is one this server could have created. */
export function readBrowserId(jar: CookieReader): string | undefined {
  const value = jar.get(BROWSER_COOKIE)?.value;
  return value && BROWSER_ID_PATTERN.test(value) ? value : undefined;
}

/** Header that tells the API which browser is asking; empty when there is no id yet. */
export function browserHeaders(jar: CookieReader): Record<string, string> {
  const id = readBrowserId(jar);
  return id ? { [BROWSER_ID_HEADER]: id } : {};
}
