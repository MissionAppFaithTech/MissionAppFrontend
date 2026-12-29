import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('@/lib/security/buildFiles', () => ({ buildVersion: () => 'build-1' }));

const REPORT = {
  type: 'csp-violation',
  url: 'https://site.test/user/maria?next=/segredo#token',
  user_agent: 'Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0',
  body: {
    documentURL: 'https://site.test/user/maria?next=/segredo#token',
    effectiveDirective: 'script-src-elem',
    blockedURL: 'https://evil.example/roubo.js?pix=maria@example.com',
    sample: 'alert("texto da pessoa")',
    disposition: 'report',
  },
};

const send = (body: unknown, type = 'application/reports+json') =>
  POST(
    new Request('https://site.test/api/security/reports', {
      method: 'POST',
      headers: { 'content-type': type, cookie: 'session=segredo' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );

let lines: string[];
let now = Date.parse('2026-12-29T10:00:31Z');
beforeEach(() => {
  // Each test in its own minute, the period that the limit counts.
  now += 120_000;
  vi.useFakeTimers({ now });
  lines = [];
  vi.spyOn(console, 'warn').mockImplementation((line: string) => void lines.push(line));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('reports of blocked content', () => {
  it('keeps what helps to investigate and nothing about the person', async () => {
    expect((await send([REPORT])).status).toBe(204);
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        event: 'content_blocked',
        page: '/user',
        rule: 'script-src-elem',
        blocked: 'other-site',
        browser: 'firefox',
        mode: 'report',
        build: 'build-1',
        hour: '2026-12-29T10',
        count: 1,
      },
    ]);
  });

  it('understands the older format, which Safari and Firefox still send', async () => {
    await send(
      {
        'csp-report': {
          'document-uri': 'https://site.test/campaign/1',
          'violated-directive': "script-src 'nonce-abc'",
          'blocked-uri': 'inline',
        },
      },
      'application/csp-report'
    );
    expect(JSON.parse(lines[0]!)).toMatchObject({
      page: '/campaign',
      rule: 'script-src',
      blocked: 'inline',
    });
  });

  it('writes one line for equal reports, with how many there were', async () => {
    await send([REPORT, REPORT, REPORT]);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ count: 3 });
  });

  it('never copies an unknown value to the log', async () => {
    await send([
      {
        ...REPORT,
        body: {
          documentURL: 'https://site.test/maria@example.com',
          effectiveDirective: 'maria@example.com',
          blockedURL: 'maria@example.com',
          disposition: 'maria@example.com',
        },
      },
    ]);
    expect(lines.join()).not.toContain('maria');
  });

  it.each([
    ['text that is not JSON', '{'],
    ['another kind of report', [{ type: 'deprecation', body: {} }]],
    ['nothing', []],
    ['a report too large', 'x'.repeat(70_000)],
  ])('answers the same and writes nothing for %s', async (_case, body) => {
    expect((await send(body)).status).toBe(204);
    expect(lines).toEqual([]);
  });

  it('stops writing when flooded, and says once how much was left out', async () => {
    for (let index = 0; index < 100; index++) await send([REPORT]);
    expect(lines).toHaveLength(60);
    vi.advanceTimersByTime(60_000);
    await send([REPORT]);
    expect(lines.slice(60).map((line) => JSON.parse(line))).toEqual([
      { event: 'content_reports_dropped', count: 40 },
      expect.objectContaining({ event: 'content_blocked' }),
    ]);
  });
});
