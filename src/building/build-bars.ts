import { copyBar } from '../data/bars.ts';
import type { Bar, Interval } from '../types.ts';
import { foreignBar } from './foreign-bar.ts';
import type { SessionCalendar } from './calendar.ts';
import { periodStart } from './periods.ts';

/** Builds bars from smaller ones. Those outside every session are left out. */
export function buildBars(source: readonly Bar[], target: Interval, calendar: SessionCalendar | null): Bar[] {
  const bars: Bar[] = [];
  for (const small of source) {
    const time = periodStart(small.time, target, calendar);
    if (time === null) {
      continue;
    }
    const bar = foreignBar(small);
    const open = bars.at(-1);
    if (open?.time !== time) {
      bars.push(copyBar({ ...bar, time }));
      continue;
    }
    open.high = Math.max(open.high, bar.high);
    open.low = Math.min(open.low, bar.low);
    open.close = bar.close;
    if (bar.volume !== undefined) {
      open.volume = (open.volume ?? 0) + bar.volume;
    }
  }
  return bars;
}
