// Which bars a profile has.
import { isCalendarInterval } from '../../interval.ts';
import type { Layer } from '../../module-types.ts';
import type { Bar, Interval } from '../../types.ts';
import { barsOfDay, beginningsOfDays } from '../days.ts';
import { Memory } from '../memory.ts';
import type { Place } from './picked.ts';
import { texts } from './texts.ts';

export type Data = Parameters<NonNullable<Layer['update']>>[0];

/** Bars from one place to another, both included. */
export interface Range {
  readonly from: number;
  readonly to: number;
}

/** Why there is nothing. */
export interface Problem {
  /** One of `texts`. */
  readonly text: string;
  /** When the first bar opened that was picked. */
  readonly date?: number | undefined;
  /** On which it was picked. */
  readonly interval?: Interval | undefined;
  /** The chart can go there. */
  readonly isFar?: boolean | undefined;
  /** One of its bars is not there any more, so it needs another one. */
  readonly isGone?: boolean | undefined;
}

/** The bars in view, and how wide each is, in CSS pixels. */
export interface View extends Range {
  readonly barWidth: number;
}

export interface Found {
  /** From the left to the right. */
  readonly ranges: readonly Range[];
  /** Those in view of a day whose beginning is not loaded. */
  readonly cut?: Range | undefined;
  readonly problem?: Problem | undefined;
}

export interface Ranges {
  /** Those that touch the bars in view, or that were picked. */
  find(data: Data, view: View, place: Place): Found;
  /** How many bars it needs before the first one in view, after `find`. */
  readonly history: number;
}

/** With less room, in CSS pixels, the line of a day would be a dot. */
const LEAST_DAY = 4;

export const inView = (): Ranges => ({
  find: (_, view) => ({ ranges: [{ from: view.from, to: view.to }] }),
  history: 0,
});

/** Whole trading days, also the parts of them that are out of sight. */
export class Days implements Ranges {
  history = 0;
  private known: { readonly of: string; readonly bars: readonly Bar[]; readonly begins: readonly boolean[] } | null =
    null;

  find(data: Data, view: View): Found {
    this.history = 0;
    if (isCalendarInterval(data.interval)) {
      return { ranges: [], problem: { text: texts.belowDay } };
    }
    const begins = this.beginnings(data);
    const { complete } = data;
    let from = view.from;
    while (from > 0 && !begins[from]) {
      from--;
    }
    // The start of all history counts as that of its first day. Nobody knows what is missing of any other.
    const isKnown = begins[from] || complete;
    this.history = barsOfDay(data) + (isKnown ? 0 : view.from);
    if (!isKnown) {
      while (from <= view.to && !begins[from]) {
        from++;
      }
    }
    const cut = from > view.from && !isKnown ? { from: view.from, to: Math.min(view.to, from - 1) } : undefined;
    const ranges: Range[] = [];
    while (from <= view.to) {
      let to = from;
      while (to + 1 < begins.length && !begins[to + 1]) {
        to++;
      }
      ranges.push({ from, to });
      from = to + 1;
    }
    if (ranges.length * LEAST_DAY > (view.to - view.from + 1) * view.barWidth) {
      this.history = 0;
      return { ranges: [], problem: { text: texts.tooMany } };
    }
    return { ranges, cut };
  }

  /** They depend on the times alone, so another price changes nothing. */
  private beginnings(data: Data): readonly boolean[] {
    const { bars, symbol, interval } = data;
    const of = JSON.stringify([symbol.timezone, symbol.hours, interval]);
    const { known } = this;
    const isSame =
      known?.of === of &&
      known.bars.length === bars.length &&
      (known.bars === bars || bars.every(({ time }, i) => time === known.bars[i]!.time));
    this.known = { of, bars, begins: isSame ? known.begins : beginningsOfDays(new Memory(), bars, data) };
    return this.known.begins;
  }
}
