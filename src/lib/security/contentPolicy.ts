import { createHash } from 'node:crypto';
import { preparedPages } from './preparedPages';

const REPORTS_PATH = '/api/security/reports';
const REPORTS_GROUP = 'ma-csp';
/** `Reporting-Endpoints` header: where `report-to` sends. */
export const REPORTING_ENDPOINTS = `${REPORTS_GROUP}="${REPORTS_PATH}"`;

const VIDEO_PLAYERS = ['https://www.youtube-nocookie.com', 'https://player.vimeo.com'];

/**
 * The only `style="…"` attributes the server may send, each approved by its exact text.
 * Next.js and MUI write them; ours go in `sx` or `className`. A new one shows up as a
 * failure of `e2e/content-policy.spec.ts`.
 */
const INLINE_STYLES = [
  // `next/image`, alone and with `fill`.
  'color:transparent',
  'position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent',
  // MUI: elevations of `Paper`, buttons that can show a wait, tabs, `Collapse`, the measuring
  // copy of a text area, and spinners.
  ...[0, 1, 2, 3, 4, 6, 8, 16, 24].map(
    (level) =>
      `--Paper-shadow:var(--mui-shadows-${level});--Paper-overlay:var(--mui-overlays-${level})`
  ),
  'display:contents',
  'overflow:hidden;margin-bottom:0',
  'width:99px;height:99px;position:absolute;top:-9999px;overflow:scroll;pointer-events:none',
  'min-height:0px',
  'visibility:hidden;position:absolute;overflow:hidden;height:0;top:0;left:0;transform:translateZ(0);padding-top:0;padding-bottom:0',
  ...[20, 32, 40].map((size) => `width:${size}px;height:${size}px`),
  'transform:translateX(-100%)',
  // Country list of the phone field.
  'visibility:visible',
  'display:none',
  // QR code of the campaign.
  'height:1024px;width:1024px',
];

const fingerprint = (text: string) =>
  `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/** MUI creates an empty `<style>` in the browser and fills it rule by rule. */
const EMPTY_STYLE_TAG = fingerprint('');
const INLINE_STYLE_RULE = `'unsafe-hashes' ${INLINE_STYLES.map(fingerprint).join(' ')}`;

/** `URL` accepts `*` and `;` in a name, which mean something else in a rule. */
const PLAIN_HOST = /^[a-z0-9.-]+$/;
const THIS_COMPUTER = new Set(['localhost', '127.0.0.1']);

/** Where images are stored and uploaded to; plain HTTP only on this computer. */
function mediaOrigins(): string[] {
  const origins = (process.env.MEDIA_ORIGINS ?? '').split(/\s+/).filter(Boolean);
  for (const origin of origins) {
    const url = URL.canParse(origin) ? new URL(origin) : null;
    const secure = url?.protocol === 'https:' || THIS_COMPUTER.has(url?.hostname ?? '');
    if (!url || url.origin !== origin || !PLAIN_HOST.test(url.hostname) || !secure) {
      throw new Error(`MEDIA_ORIGINS has an address that is not a plain https origin: ${origin}`);
    }
  }
  return origins;
}

/**
 * What a page may run and load (ADR-0011). Scripts run only with this visit's one-time
 * code or, on the pages built in advance, with a fingerprint taken at build time.
 */
export function contentPolicy(pathname: string, nonce: string): string {
  const prepared = preparedPages()[pathname];
  const media = mediaOrigins();
  const scripts = prepared
    ? ["'self'", ...prepared.scripts]
    : // React rebuilds server errors with `eval` in development only.
      [
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        ...(process.env.NODE_ENV === 'development' ? ["'unsafe-eval'"] : []),
      ];
  const styles = prepared ? prepared.styles : [`'nonce-${nonce}'`];

  return [
    ['default-src', "'none'"],
    ['script-src', ...scripts],
    ['script-src-attr', "'none'"],
    ['style-src-elem', "'self'", EMPTY_STYLE_TAG, ...styles],
    ['style-src-attr', INLINE_STYLE_RULE],
    ['img-src', "'self'", 'blob:', 'data:', ...media],
    ['font-src', "'self'"],
    ['connect-src', "'self'", ...media],
    ['frame-src', ...VIDEO_PLAYERS],
    ['manifest-src', "'self'"],
    ['form-action', "'self'"],
    ['base-uri', "'none'"],
    ['object-src', "'none'"],
    ['worker-src', "'none'"],
    ['frame-ancestors', "'none'"],
    ['require-trusted-types-for', "'script'"],
    ['trusted-types', 'nextjs', 'default'],
    ['report-uri', REPORTS_PATH],
    ['report-to', REPORTS_GROUP],
  ]
    .map((rule) => rule.join(' '))
    .join('; ');
}
