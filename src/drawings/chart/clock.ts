import { isCalendarInterval, parseInterval } from '../../interval.ts';
import { fromZoned, toZoned } from '../../scale/time-zone.ts';
import type { DrawingPoint } from '../types.ts';
import type { Scene } from './dragged.ts';
import { pointAt } from './points.ts';

/** What a form shows of the time of a point: that of its bar here, on the clock of the time axis. */
export interface ClockTime {
  /** 'YYYY-MM-DD' */
  readonly day: string;
  /** 'HH:MM', with seconds where bars have them. Null: the bars are days or longer. */
  readonly time: string | null;
}

export function clockOf(
  point: DrawingPoint,
  { places, series: { interval } }: Pick<Scene, 'places' | 'series'>,
  timezone: string,
): ClockTime {
  const place = places.indexOf(point.time, point.interval);
  // Without a place it is before the bars, and has only its own time.
  const time = place ? places.timeOf(place.index)! : point.time;
  const isDated = isCalendarInterval(place ? interval : point.interval);
  const [day, clock] = new Date(isDated ? time : toZoned(time, timezone)).toISOString().split('T') as [string, string];
  if (isCalendarInterval(interval)) {
    return { day, time: null };
  }
  return { day, time: clock.slice(0, parseInterval(interval).unit === 's' ? 8 : 5) };
}

/** A point at the bar of this time, or at the time itself before the bars that are loaded. Null: it is no time. */
export function pointAtClock(
  { day, time }: ClockTime,
  price: number,
  { places, series }: Pick<Scene, 'places' | 'series'>,
  timezone: string,
): DrawingPoint | null {
  const { interval } = series;
  // An hour of one digit, or of none.
  const clock = (time ?? '0:00').trim().replace(/^\d?(?=:)/, (hour) => hour.padStart(2, '0'));
  const typed = Date.parse(`${day}T${clock}Z`);
  if (Number.isNaN(typed)) {
    return null;
  }
  const at = isCalendarInterval(interval) ? typed : fromZoned(typed, timezone);
  const place = places.indexOf(at, interval);
  return place ? pointAt(place.index, price, places, series) : { time: at, price, interval };
}
