import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reportAction } from '@/app/actions/report';
import { submitReport, type ReportPayload } from './report.service';

vi.mock('@/app/actions/report', () => ({ reportAction: vi.fn() }));

const payload: ReportPayload = {
  targetType: 'post',
  targetId: '019a0000-0000-7000-8000-000000000001',
  reason: 'spam',
  details: 'Link suspeito',
};

describe('submitReport', () => {
  beforeEach(() => {
    vi.mocked(reportAction).mockReset();
  });

  it('sends the report through the Server Action', async () => {
    vi.mocked(reportAction).mockResolvedValue({ ok: true, data: { reported: true } });

    await expect(submitReport(payload)).resolves.toBeUndefined();
    expect(reportAction).toHaveBeenCalledWith(null, payload);
  });

  it('passes on an already reported target as a 409', async () => {
    vi.mocked(reportAction).mockResolvedValue({
      ok: false,
      status: 409,
      message: 'Você já denunciou este conteúdo.',
    });

    await expect(submitReport(payload)).rejects.toMatchObject({
      status: 409,
      message: 'Você já denunciou este conteúdo.',
    });
  });
});
