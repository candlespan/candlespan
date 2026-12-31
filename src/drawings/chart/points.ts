import { intervalMs, isCalendarInterval } from '../../interval.ts';
import { toTick } from '../../scale/price-labels.ts';
import { fromZoned, toZoned } from '../../scale/time-zone.ts';
import { endOf } from '../../time/periods.ts';
import type { Frame } from '../../module-types.ts';
import type { Places } from '../../time/places.ts';
import type { Interval } from '../../types.ts';
import type { AnyTool } from '../tools/define.ts';
import type { DrawingPoint } from '../types.ts';

const DAY = 86_400_000;

/** What the bars are that the chart shows. */
export interface Series {
  readonly interval: Interval;
  /** Of the exchange, never the one that the chart shows. */
  readonly timezone: string;
  readonly tickSize: number;
  /** No older bars are left to load. */
  readonly complete: boolean;
  /** Its weeks begin on Sunday. */
  readonly fromSunday: boolean;
}

export { toTick };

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
        const { time, interval } = points[timeFrom[i] ?? i] ?? point;
        return { ...point, time, interval };
      })
    : points;

/** The point `bars` farther, for a move of the whole drawing. Null: it has no place, or would have none there. */
export function shifted(
  point: DrawingPoint,
  bars: number,
  price: number,
  places: Places,
  { interval, timezone, fromSunday }: Series,
): DrawingPoint | null {
  if (!bars) {
    return { ...point, price };
  }
  const here = places.indexOf(point.time, point.interval);
  if (!here) {
    return null;
  }
  const [from, to] = [places.timeOf(here.index), places.timeOf(here.index + bars)];
  if (from === null || to === null) {
    return null;
  }
  const shorter = intervalMs(interval) - intervalMs(point.interval);
  if (shorter <= 0) {
    return { time: to, price, interval };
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
