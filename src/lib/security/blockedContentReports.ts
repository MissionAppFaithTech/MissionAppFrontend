import { z } from 'zod';

/** What the log keeps of a report: enough to investigate, nothing about the person. */
export type BlockedContent = {
  page: string;
  rule: string;
  blocked: 'inline' | 'eval' | 'trusted-types' | 'data' | 'our-site' | 'other-site' | 'other';
  browser: 'firefox' | 'edge' | 'chrome' | 'safari' | 'other';
  mode: 'report' | 'enforce';
};

const PAGES = new Set([
  'admin',
  'bring-mission-app-to-your-church',
  'campaign',
  'explore',
  'forgot-password',
  'login',
  'missionary-council',
  'profile',
  'register',
  'reset-password',
  'select-role',
  'user',
]);

const RULES = new Set([
  'base-uri',
  'connect-src',
  'default-src',
  'font-src',
  'form-action',
  'frame-ancestors',
  'frame-src',
  'img-src',
  'manifest-src',
  'media-src',
  'object-src',
  'require-trusted-types-for',
  'script-src',
  'script-src-attr',
  'script-src-elem',
  'style-src',
  'style-src-attr',
  'style-src-elem',
  'trusted-types',
  'worker-src',
]);

/** Reporting API (Chromium) and, below, the older format of Firefox and Safari. */
const newReport = z.object({
  type: z.literal('csp-violation'),
  body: z.object({
    documentURL: z.string(),
    effectiveDirective: z.string(),
    blockedURL: z.string().nullish(),
    disposition: z.string().nullish(),
  }),
});
const oldReport = z.object({
  'csp-report': z.object({
    'document-uri': z.string(),
    'effective-directive': z.string().nullish(),
    'violated-directive': z.string().nullish(),
    'blocked-uri': z.string().nullish(),
    disposition: z.string().nullish(),
  }),
});

function pageOf(address: string): string {
  if (!/^https?:/.test(address) || !URL.canParse(address)) return 'other';
  const [, first = ''] = new URL(address).pathname.split('/');
  if (first === '') return '/';
  return PAGES.has(first) ? `/${first}` : 'other';
}

function ruleOf(directive: string): string {
  const [name = ''] = directive.trim().split(/\s/);
  return RULES.has(name) ? name : 'other';
}

function blockedOf(blocked: string, page: string): BlockedContent['blocked'] {
  if (blocked === 'inline' || blocked === 'eval') return blocked;
  if (blocked.startsWith('trusted-types')) return 'trusted-types';
  if (/^(data|blob)\b/.test(blocked)) return 'data';
  if (!URL.canParse(blocked) || !URL.canParse(page)) return 'other';
  return new URL(blocked).origin === new URL(page).origin ? 'our-site' : 'other-site';
}

function browserOf(userAgent: string): BlockedContent['browser'] {
  if (/firefox|fxios/i.test(userAgent)) return 'firefox';
  if (/edg/i.test(userAgent)) return 'edge';
  if (/chrome|crios/i.test(userAgent)) return 'chrome';
  return /safari/i.test(userAgent) ? 'safari' : 'other';
}

/** Reads one report as untrusted input: each field becomes a value of a closed list. */
export function readReport(report: unknown, userAgent: string): BlockedContent | null {
  const current = newReport.safeParse(report);
  const older = oldReport.safeParse(report);
  if (!current.success && !older.success) return null;

  const fields = current.success
    ? {
        page: current.data.body.documentURL,
        rule: current.data.body.effectiveDirective,
        blocked: current.data.body.blockedURL,
        mode: current.data.body.disposition,
      }
    : {
        page: older.data!['csp-report']['document-uri'],
        rule:
          older.data!['csp-report']['effective-directive'] ??
          older.data!['csp-report']['violated-directive'],
        blocked: older.data!['csp-report']['blocked-uri'],
        mode: older.data!['csp-report'].disposition,
      };
  return {
    page: pageOf(fields.page),
    rule: ruleOf(fields.rule ?? ''),
    blocked: blockedOf(fields.blocked ?? '', fields.page),
    browser: browserOf(userAgent),
    mode: fields.mode === 'enforce' ? 'enforce' : 'report',
  };
}
