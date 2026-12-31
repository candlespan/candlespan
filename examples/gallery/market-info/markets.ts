import type { DayPhases, MarketInfo, MarketSource } from '@candlespan/market-info';

// The made-up market never stops, so its three sessions fill the day. Real hours can have gaps, days off and holidays.
const day: DayPhases = { before: ['00:00-08:00'], main: ['08:00-16:00'], after: ['16:00-24:00'] };

/** What your platform knows about its markets. One object is enough for all charts of a page. */
export class Markets implements MarketSource {
  private isHalted = false;
  private readonly watching = new Set<(changed: MarketInfo) => void>();

  /** Ask your server here, and pass the signal to `fetch`. Every field can be left out. */
  async info(symbolId: string): Promise<MarketInfo> {
    return {
      description: `${symbolId} Corporation`,
      exchange: 'Northgate Exchange',
      kind: 'Share',
      hours: {
        week: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day },
        // Holidays and short days, such as { '2030-12-25': { name: 'Christmas', main: [] } }.
        exceptions: {},
      },
      groups: [
        {
          title: 'Your account',
          rows: [
            { label: 'Smallest order', value: 1, unit: 'share' },
            { label: 'Margin', value: 20, unit: '%' },
            { label: 'Overnight, long', value: -0.0114, unit: 'USD', detail: 'Per share. Three times on Wednesday' },
          ],
        },
        {
          title: 'Documents',
          rows: [{ label: 'Key information document', value: 'Open', link: 'https://example.com/' }],
        },
      ],
    };
  }

  /** For what changes in the middle of a day. Your server should send the present state first, and again after a break. */
  watch(_symbolId: string, tell: (changed: MarketInfo) => void) {
    this.watching.add(tell);
    tell(this.status);
    return () => void this.watching.delete(tell);
  }

  /** What your server would do. */
  halt(isHalted: boolean) {
    this.isHalted = isHalted;
    for (const tell of this.watching) {
      tell(this.status);
    }
  }

  /** Null says that nothing is special now. */
  private get status(): MarketInfo {
    return { status: this.isHalted ? { state: 'halted', reason: 'News pending' } : null };
  }
}
