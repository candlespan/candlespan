import { intervalMs, parseInterval } from '../interval.ts';
import { toZoned } from '../scale/time-zone.ts';
import type { Interval } from '../types.ts';
import type { SessionCalendar } from './calendar.ts';

const DAY = 86_400_000;
const QUARTER = 900_000; // clocks change on a quarter hour in every zone

/**
 * Start of the bar that a smaller bar belongs to. Null outside every session.
 * Without a calendar only W and M have an answer, and weeks start on Monday. A day has the date of its trading day.
 */
export function periodStart(time: number, target: Interval, calendar: SessionCalendar | null): number | null {
  const { count, unit } = parseInterval(target);
  // Daily bars carry their trading day as 00:00 UTC, so weeks and months are read in UTC.
  if (unit === 'W') {
    const daysIn = (new Date(time).getUTCDay() + 8 - (calendar?.firstDay ?? 2)) % 7;
    return Math.floor(time / DAY) * DAY - daysIn * DAY;
  }
  if (unit === 'M') {
    const date = new Date(time);
    // Counted from January, of every second year when the bar is longer than one, and so on.
    const month = (date.getUTCFullYear() % Math.ceil(count / 12)) * 12 + date.getUTCMonth();
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - (month % count));
  }
  const session = calendar?.find(time);
  if (session && unit === 'D') {
    return session.day;
  }
  return session ? clockStart(time, intervalMs(target), session.clock, calendar!.timezone) : null;
}

/**
 * A bar starts whenever the exchange clock shows a whole number of steps since the session started.
 * When the clock skips that time, the bar starts right after the jump. When it shows it twice, two bars start.
 * So the days of a change have 23 and 25 hour bars, and a 4h bar over the change lasts 3 or 5 hours.
 */
function clockStart(time: number, step: number, sessionClock: number, timezone: string): number {
  const clock = toZoned(time, timezone);
  const boundary = sessionClock + Math.floor((clock - sessionClock) / step) * step;
  const start = time - (clock - boundary);
  if (toZoned(start, timezone) === boundary) {
    return start;
  }
  // The clock changed after the start. Go back by quarters to a time that shows it, or to the jump that skipped it.
  const quarter = Math.floor(time / QUARTER) * QUARTER;
  return boundary > toZoned(quarter - 1, timezone) ? quarter : clockStart(quarter - 1, step, sessionClock, timezone);
}
