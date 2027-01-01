import { isCalendarInterval } from '../../interval.ts';
import { countFirst } from '../../time/count.ts';
import { weekFromSunday } from '../../time/hours.ts';
import { endOf } from '../../time/periods.ts';
import type { Interval } from '../../types.ts';
import type { Data, Found, Ranges, View } from './ranges.ts';
import { texts } from './texts.ts';

/** So many pages of older bars the chart loads for a study that starts before them, as for a drawing. */
const PAGES = 5;

/** What a trader has picked. Without `to` it goes on until now. */
export interface Place {
  readonly from?: number | undefined;
  readonly to?: number | undefined;
  /** On which it was picked. */
  readonly interval?: Interval | undefined;
}

/** From one bar that a trader has picked to another one, or to the newest. */
export class Picked implements Ranges {
  history = 0;
  private pages = { of: '', first: NaN, count: 0 };

  find(data: Data, view: View, place: Place): Found {
    this.history = 0;
    const { bars, interval, symbol, complete } = data;
    const { from, to, interval: own = interval } = place;
    const first = bars[0]?.time;
    if (from === undefined || first === undefined) {
      return { ranges: [] };
    }
    const isSame = own === interval;
    const fromSunday = weekFromSunday(symbol.hours);
    const ends = (time: number, of: Interval) => endOf(time, of, fromSunday);
    if (from < first && complete && (isSame || first >= ends(from, own))) {
      return gone(from);
    }
    if (from < first && !complete) {
      const of = `${symbol.id} ${interval} ${from}`;
      if (of !== this.pages.of) {
        this.pages = { of, first: NaN, count: 0 };
      }
      if (first !== this.pages.first) {
        this.pages = { of, first, count: this.pages.count + 1 };
      }
      if (this.pages.count > PAGES) {
        return { ranges: [], problem: { text: texts.startsAt, date: from, isFar: true } };
      }
      this.history = view.from + 1;
      return { ranges: [] };
    }
    const end = to === undefined ? Infinity : ends(to, own);
    const start = countFirst(bars.length, (i) => bars[i]!.time < from);
    const last =
      countFirst(bars.length, (i) => (isSame && to !== undefined ? bars[i]!.time <= to : bars[i]!.time < end)) - 1;
    // A bar that begins before the start or ends after the end has volume that does not belong to it.
    const isCut =
      !isSame &&
      ((start > 0 && bars[start]?.time !== from && ends(bars[start - 1]!.time, interval) > from) ||
        (to !== undefined && last >= 0 && ends(bars[last]!.time, interval) > end));
    // The date of a day is not the moment at which its market opens.
    const isOther = isCalendarInterval(own) !== isCalendarInterval(interval);
    if (isCut || isOther) {
      return { ranges: [], problem: { text: texts.otherInterval, interval: own } };
    }
    // The next one would be another bar than the trader has picked. On other intervals any of the time of that bar will do.
    const begin = bars[start]?.time ?? Infinity;
    if (isSame ? begin !== from : begin >= ends(from, own)) {
      return gone(from);
    }
    if (
      to !== undefined &&
      (isSame ? bars[last]?.time !== to : last < start || ends(bars[last]!.time, interval) <= to)
    ) {
      return gone(to);
    }
    return { ranges: [{ from: start, to: last }] };
  }
}

const gone = (date: number): Found => ({ ranges: [], problem: { text: texts.noBar, date, isGone: true } });
