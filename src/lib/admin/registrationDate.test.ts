import { afterEach, expect, it, vi } from 'vitest';

const { DateTimeFormat } = Intl;

/** Test workers ignore a new `TZ`, so the zone of the computer is given here. */
function computerIn(zone: string) {
  vi.stubGlobal('Intl', {
    DateTimeFormat: class extends DateTimeFormat {
      constructor(locale: string, options?: Intl.DateTimeFormatOptions) {
        super(locale, { timeZone: zone, ...options });
      }
    },
  });
  vi.resetModules();
}

afterEach(() => vi.unstubAllGlobals());

it.each(['America/Sao_Paulo', 'Asia/Tokyo', 'America/Los_Angeles'])(
  'shows the day and hour of Brasília on a computer in %s',
  async (zone) => {
    computerIn(zone);
    const { registrationDate } = await import('./registrationDate');
    expect(registrationDate('2026-12-30T01:30:00.000Z')).toBe('29/12/2026 às 22:30');
    expect(registrationDate('2026-07-01T15:05:00.000Z')).toBe('01/07/2026 às 12:05');
  }
);
