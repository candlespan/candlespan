import { matchBars } from '../time/match.ts';
import type { Bar, Interval } from '../types.ts';

/**
 * The close of another symbol at each bar of the chart, null where it has none: from its last bar that opened no later. While
 * the last bar of the chart is open that is its newest price. Days, weeks and months are matched by date. It reads the clock
 * once.
 */
export function pricesAt(
  bars: readonly Bar[],
  other: readonly Bar[],
  about: { readonly interval: Interval; readonly timezone: string },
): (index: number) => number | null {
  // Untyped code gets here too, and `Intl` takes a missing one for that of the computer.
  if (typeof about?.interval !== 'string' || typeof about.timezone !== 'string') {
    throw new TypeError('pricesAt needs an interval and a timezone');
  }
  const match = matchBars(bars, other, about);
  return (index) => {
    const source = match.at(index);
    return source && !source.ended ? other[source.index]!.close : null;
  };
}
