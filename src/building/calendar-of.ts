import { readHours } from '../time/hours.ts';
import type { TradingHours } from '../types.ts';
import { sessionCalendar, type SessionCalendar } from './calendar.ts';

/**
 * Of hours that `checkHours` finds nothing wrong with. A week begins on Monday, and on Sunday where that is a trading day and
 * Saturday is none.
 */
export function calendarOf(hours: TradingHours, timezone: string): SessionCalendar {
  const { week, exceptions } = readHours(hours);
  const trades = (day: number) => !!week.get(day)?.length;
  const dateOf = (day: number) => new Date(day).toISOString().slice(0, 10).replaceAll('-', '');
  return sessionCalendar(
    {
      firstDay: trades(0) && !trades(6) ? 1 : 2,
      week: new Map([...week].map(([day, sessions]) => [day + 1, sessions])),
      corrections: new Map([...exceptions].map(([day, sessions]) => [dateOf(day), sessions])),
    },
    timezone,
  );
}
