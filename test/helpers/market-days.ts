import type { DayPhases, MarketHours } from '../../src/market-info/types.ts';

const all = <Day>(day: Day) => ({ mon: day, tue: day, wed: day, thu: day, fri: day });
const share: DayPhases = { before: ['04:00-09:30'], main: ['09:30-16:00'], after: ['16:00-20:00'] };

/** Made up, on the clock of New York but for `tokyo`. The dates are around Christmas 2026, which is a Friday. */
export const HOURS = {
  shares: {
    week: all(share),
    exceptions: {
      '2026-12-24': { name: 'Christmas Eve', before: ['04:00-09:30'], main: ['09:30-13:00'], after: ['13:00-17:00'] },
      '2026-12-25': { name: 'Christmas', main: [] },
      '2027-01-01': { name: "New Year's Day", main: [] },
    },
  },
  futures: { week: all(['18:00-17:00']), exceptions: { '2026-12-25': { name: 'Christmas', main: [] } } },
  forex: { week: all(['17:00-17:00']), exceptions: { '2026-12-25': { name: 'Christmas', main: [] } } },
  tokyo: { week: all(['09:00-11:30', '12:30-15:30']), exceptions: {}, timezone: 'Asia/Tokyo' },
  coins: '24/7',
} as const satisfies Record<string, MarketHours>;
