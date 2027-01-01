import { isSameAt } from '../same-bar.ts';
import type { Bar } from '../types.ts';

const MOST_SERIES = 8;
const FORGOTTEN_AFTER = 60_000;

/** Which bars a Worker has. */
export class Tape {
  /** The one that was used last stands at the end. */
  private readonly sent = new Map<string, { readonly bars: readonly Bar[]; readonly at: number }>();

  /** The first bar that the Worker does not have as it is now, and the series that it can forget. `now` is that of the clock. */
  next(series: string, bars: readonly Bar[], now: number): { readonly from: number; readonly gone: readonly string[] } {
    const before = this.sent.get(series)?.bars ?? [];
    let from = 0;
    while (from < bars.length && isSameAt(bars, from, before, from)) {
      from++;
    }
    this.sent.delete(series);
    const gone = [...this.sent]
      .filter(([, { at }], i, others) => now - at > FORGOTTEN_AFTER || others.length - i >= MOST_SERIES)
      .map(([name]) => name);
    for (const name of gone) {
      this.sent.delete(name);
    }
    this.sent.set(series, { bars, at: now });
    return { from, gone };
  }
}

/** Time, open, high, low, close and volume, NaN for none, of the bars from `from` on. */
export function columnsOf(bars: readonly Bar[], from: number): Float64Array<ArrayBuffer>[] {
  const own = bars.slice(from);
  return (['time', 'open', 'high', 'low', 'close', 'volume'] as const).map((name) =>
    Float64Array.from(own, (bar) => bar[name] ?? NaN),
  );
}
