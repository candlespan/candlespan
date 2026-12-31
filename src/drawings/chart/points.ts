import { intervalMs, isCalendarInterval } from '../../interval.ts';
import { toTick as toTickOf } from '../../scale/price-labels.ts';
import { fromZoned, toZoned } from '../../scale/time-zone.ts';
import { endOf } from '../../time/periods.ts';
import type { Frame } from '../../module-types.ts';
import type { PlaceOfTime, Places } from '../../time/places.ts';
import type { Interval } from '../../types.ts';
import type { AnyTool } from '../tools/define.ts';
import type { DrawingPoint } from '../types.ts';

const DAY = 86_400_000;

/** What the bars are that the chart shows. */
export interface Series {
  readonly interval: Interval;
  /** Of the exchange, never the one that the chart shows. */
  readonly timezone: string;
  /** 0: none, for what is drawn freehand. */
  readonly tickSize: number;
  /** No older bars are left to load. */
  readonly complete: boolean;
  /** Its weeks begin on Sunday. */
  readonly fromSunday: boolean;
}

/** Without a tick a price has so many digits that nobody sees a step, also in a small part of a high price. */
export const toTick = (price: number, tickSize: number): number =>
  tickSize ? toTickOf(price, tickSize) : Number(price.toPrecision(12));

/** What the moves of a tool go by. */
export const seriesFor = (series: Series, { freehand }: AnyTool): Series =>
  freehand ? { ...series, tickSize: 0 } : series;

/** Where a point stands. One on the way to the next bar has no whole `index`. */
export function standsAt(
  { time, interval, part }: DrawingPoint,
  places: Places,
  { interval: shown, fromSunday }: Pick<Series, 'interval' | 'fromSunday'>,
): PlaceOfTime | null {
  const here = places.indexOf(time, interval);
  const longer = intervalMs(shown) - intervalMs(interval);
  if (!here || !part || longer > 0) {
    return here;
  }
  if (!longer) {
    return { ...here, index: here.index + part };
  }
  // To where a point of the next period stands, so that a line never goes back from one period to the next.
  const ends = isCalendarInterval(interval) ? endOf(time, interval, fromSunday) : time + intervalMs(interval);
  const next = places.indexOf(ends, interval)?.index ?? here.index;
  return { ...here, index: here.index + part * (next - here.index) };
}

/** A point at a place between bars. Before the first bar it stands at that one, as in `pointAt`. */
export function pointBetween(index: number, price: number, places: Places, series: Series): DrawingPoint | null {
  const inside = Math.max(0, index);
  const bar = Math.floor(inside);
  // Never 1: that is the next bar.
  const part = Math.min(999, Math.round((inside - bar) * 1000)) / 1000;
  const point = pointAt(bar, price, places, series);
  return point && (part ? { ...point, part } : point);
}

/** What an arrow key moves a price by: a tick, or a pixel if that is more. */
export const priceStep = (price: number, frame: Pick<Frame, 'y' | 'value'>, { tickSize }: Series): number =>
  Math.max(tickSize, toTick(Math.abs(frame.value(frame.y(price) - 1) - price), tickSize));

/** A point set anew. Left of the first bar nobody has a time for it, and the line would be gone when it is finished: there it stands at that bar. */
export function pointAt(index: number, price: number, places: Places, { interval }: Series): DrawingPoint | null {
  const time = places.timeOf(Math.max(0, index));
  return time === null || !Number.isFinite(price) ? null : { time, price, interval };
}

/** The points with the times that some of them take from others. */
export const withTimes = (points: readonly DrawingPoint[], { timeFrom }: AnyTool): readonly DrawingPoint[] =>
  timeFrom
    ? points.map((point, i) => {
        const { price } = point;
        return { ...(points[timeFrom[i] ?? i] ?? point), price };
      })
    : points;

/** The point `bars` farther, for a move of the whole drawing. Null: it has no place, or would have none there. */
export function shifted(
  point: DrawingPoint,
  bars: number,
  price: number,
  places: Places,
  series: Series,
): DrawingPoint | null {
  const { interval, timezone, fromSunday } = series;
  if (!bars) {
    return { ...point, price };
  }
  const here = places.indexOf(point.time, point.interval);
  if (!here) {
    return null;
  }
  const shorter = intervalMs(interval) - intervalMs(point.interval);
  if (shorter < 0) {
    const index = standsAt(point, places, series)!.index + bars;
    return index < 0 ? null : pointBetween(index, price, places, series);
  }
  const [from, to] = [places.timeOf(here.index), places.timeOf(here.index + bars)];
  if (from === null || to === null) {
    return null;
  }
  if (!shorter) {
    return { ...point, price, time: to };
  }
  if (!isCalendarInterval(interval)) {
    return { ...point, price, time: to + Math.min(point.time - from, shorter) };
  }
  // By the clock of the exchange, so that 14:35 stays 14:35 when the clocks change, and by days, because a month can be shorter.
  const isDated = isCalendarInterval(point.interval);
  let time = to + (isDated ? point.time : toZoned(point.time, timezone)) - from;
  while (time >= endOf(to, interval, fromSunday)) {
    time -= DAY;
  }
  return { ...point, price, time: isDated ? time : fromZoned(time, timezone) };
}
