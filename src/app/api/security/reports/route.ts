import { readReport } from '@/lib/security/blockedContentReports';
import { buildVersion } from '@/lib/security/buildFiles';

const MAX_BYTES = 64 * 1024;
const MAX_REPORTS = 50;
const LINES_PER_MINUTE = 60;

let minute = { startedAt: 0, lines: 0, dropped: 0 };

/** The log line, unless this server already wrote too many: a flood must not fill the disk. */
function write(entry: object) {
  const now = Date.now();
  if (now - minute.startedAt >= 60_000) {
    if (minute.dropped > 0) {
      console.warn(JSON.stringify({ event: 'content_reports_dropped', count: minute.dropped }));
    }
    minute = { startedAt: now, lines: 0, dropped: 0 };
  }
  if (minute.lines >= LINES_PER_MINUTE) {
    minute.dropped += 1;
    return;
  }
  minute.lines += 1;
  console.warn(JSON.stringify(entry));
}

/** The body as text, or nothing as soon as it goes over the limit. */
async function readLimited(request: Request): Promise<string> {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return '';
    }
    text += decoder.decode(value, { stream: true });
  }
}

/**
 * Receives what the browsers blocked under the script rules (ADR-0011). It always answers
 * the same, and a report changes nothing: anyone can send one, and extensions cause many.
 */
export async function POST(request: Request) {
  const answer = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  let received: unknown;
  try {
    received = JSON.parse(await readLimited(request));
  } catch {
    return answer;
  }

  const userAgent = request.headers.get('user-agent') ?? '';
  const counts = new Map<string, number>();
  for (const item of (Array.isArray(received) ? received : [received]).slice(0, MAX_REPORTS)) {
    const report = readReport(item, agentOf(item) ?? userAgent);
    if (!report) continue;
    const key = JSON.stringify(report);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const hour = new Date().toISOString().slice(0, 13);
  for (const [report, count] of counts) {
    write({
      event: 'content_blocked',
      ...(JSON.parse(report) as object),
      build: buildVersion(),
      hour,
      count,
    });
  }
  return answer;
}

/** The Reporting API may send reports later, so each one names the browser it came from. */
function agentOf(report: unknown): string | undefined {
  if (typeof report !== 'object' || report === null || !('user_agent' in report)) return undefined;
  return typeof report.user_agent === 'string' ? report.user_agent : undefined;
}
