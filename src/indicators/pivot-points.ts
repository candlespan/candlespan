import { isCalendarInterval, parseInterval } from '../interval.ts';
import type { Bar } from '../types.ts';
import { barsOfDay, beginningsOfDays } from './days.ts';
import { defineLive } from './define-live.ts';
import type { About } from './define.ts';
import type { Memory } from './memory.ts';
import { colorOf, ORANGE, PINK, TEAL, TREND, widthOf } from './parts.ts';
import { windowed } from './stages.ts';

/** Whether a period begins with this bar: a trading day, for daily bars a month, and for longer ones a year. */
function beginnings(memory: Memory, bars: readonly Bar[], about: About): boolean[] {
  if (!isCalendarInterval(about.interval)) {
    return beginningsOfDays(memory, bars, about);
  }
  // Their times are the days of the exchange, at midnight UTC.
  const letters = parseInterval(about.interval).unit === 'D' ? 7 : 4; // 2026-12 or 2026
  const periods = bars.map(({ time }) => new Date(time).toISOString().slice(0, letters));
  return windowed(memory, periods, 1, (all) => all.map((period, i) => period !== all[i - 1]));
}

/** The bars of the longest period. */
function barsOfPeriod(about: About): number {
  if (!isCalendarInterval(about.interval)) {
    return barsOfDay(about);
  }
  const { count, unit } = parseInterval(about.interval);
  return Math.ceil({ D: 31, W: 53, M: 12 }[unit as 'D' | 'W' | 'M'] / count);
}

/** The pivot of the floor traders: from the high, the low and the close of the period before, the same for all bars of this one. */
export const pivotPoints = /* @__PURE__ */ defineLive({
  id: 'pivot-points',
  name: 'Pivots',
  description: 'Classic pivot points',
  keywords: ['floor pivots', 'support', 'resistance'],
  group: TREND,
  inputs: {
    pivotColor: colorOf('Pivot color', ORANGE),
    resistanceColor: colorOf('Resistance color', PINK),
    supportColor: colorOf('Support color', TEAL),
    size: widthOf('Point size', 2),
  },
  warmup: (_, about) => 2 * barsOfPeriod(about),
  pane: 'main',
  // Points, because a line would join the levels of two days. With the outer levels on the axis the candles would be small.
  plots: {
    pivot: { type: 'points', color: 'pivotColor', width: 'size' },
    r1: { type: 'points', color: 'resistanceColor', width: 'size' },
    r2: { type: 'points', color: 'resistanceColor', width: 'size', scales: false },
    r3: { type: 'points', color: 'resistanceColor', width: 'size', scales: false },
    s1: { type: 'points', color: 'supportColor', width: 'size' },
    s2: { type: 'points', color: 'supportColor', width: 'size', scales: false },
    s3: { type: 'points', color: 'supportColor', width: 'size', scales: false },
  },
  calculate(bars, _, about, memory) {
    const begins = beginnings(memory, bars, about);
    const values: Record<'pivot' | 'r1' | 'r2' | 'r3' | 's1' | 's2' | 's3', number[]> = {
      pivot: [],
      r1: [],
      r2: [],
      r3: [],
      s1: [],
      s2: [],
      s3: [],
    };
    // The first period may have begun before the first bar that is loaded.
    const own = memory.keep({
      now: about.complete ? { high: -Infinity, low: Infinity } : { high: NaN, low: NaN },
      before: { high: NaN, low: NaN, close: NaN },
      last: null as Bar | null,
    });
    bars.forEach((bar, i) => {
      if (own.last && begins[i]) {
        own.before = { ...own.now, close: own.last.close };
        own.now = { high: -Infinity, low: Infinity };
      }
      own.now = { high: Math.max(own.now.high, bar.high), low: Math.min(own.now.low, bar.low) };
      own.last = bar;
      const { before } = own;
      const pivot = (before.high + before.low + before.close) / 3;
      const range = before.high - before.low;
      values.pivot.push(pivot);
      values.r1.push(2 * pivot - before.low);
      values.s1.push(2 * pivot - before.high);
      values.r2.push(pivot + range);
      values.s2.push(pivot - range);
      values.r3.push(before.high + 2 * (pivot - before.low));
      values.s3.push(before.low - 2 * (before.high - pivot));
    });
    return values;
  },
});
