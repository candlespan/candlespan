import { fromZoned, toZoned } from '../scale/time-zone.ts';

const DAY = 86_400_000;

/** One session, in milliseconds from 00:00 of its trading day on the exchange clock. */
export interface Hours {
  start: number;
  end: number; // exclusive
}

export interface Schedule {
  firstDay: number; // of the week, 1 = Sunday ... 7 = Saturday
  week: ReadonlyMap<number, readonly Hours[]>; // by day of the week, 1 = Sunday
  corrections: ReadonlyMap<string, readonly Hours[]>; // by trading day as YYYYMMDD
}

export interface Session {
  day: number; // the trading day, midnight UTC
  start: number; // Unix milliseconds UTC, like end
  end: number; // exclusive
  clock: number; // start as the exchange clock shows it, see toZoned; later than that when the clock skips it
}

export interface SessionCalendar {
  firstDay: number; // of the week, 1 = Sunday ... 7 = Saturday
  timezone: string;
  starts: readonly number[]; // of all sessions, in milliseconds from 00:00 of the trading day on the exchange clock
  find(time: number): Session | null; // the session that contains the time
  startsBetween(after: number, before: number): boolean; // whether any session does, both exclusive and at most a day apart
  opens(day: number): number; // when the first session of a trading day starts, the day itself if it has none
}

export function sessionCalendar({ firstDay, week, corrections }: Schedule, timezone: string): SessionCalendar {
  const cache = new Map<number, Session[]>();

  const sessionsOf = (day: number) => {
    let sessions = cache.get(day);
    if (!sessions) {
      const date = new Date(day);
      const correction = corrections.get(date.toISOString().slice(0, 10).replaceAll('-', ''));
      sessions = (correction ?? week.get(date.getUTCDay() + 1) ?? []).map(({ start, end }) => ({
        day,
        start: fromZoned(day + start, timezone),
        end: fromZoned(day + end, timezone),
        clock: day + start,
      }));
      cache.set(day, sessions);
    }
    return sessions;
  };

  return {
    firstDay,
    timezone,
    starts: [...week.values(), ...corrections.values()].flat().map(({ start }) => start),
    find(time) {
      const today = Math.floor(toZoned(time, timezone) / DAY) * DAY;
      // Times above 2400 end a day late, and F6 starts six days early.
      for (let day = today - DAY; day <= today + 6 * DAY; day += DAY) {
        const session = sessionsOf(day).find(({ start, end }) => time >= start && time < end);
        if (session) {
          return session;
        }
      }
      return null;
    },
    startsBetween(after, before) {
      const today = Math.floor(toZoned(after, timezone) / DAY) * DAY;
      for (let day = today - DAY; day <= today + 7 * DAY; day += DAY) {
        if (sessionsOf(day).some(({ start }) => start > after && start < before)) {
          return true;
        }
      }
      return false;
    },
    opens: (day) => sessionsOf(day)[0]?.start ?? day,
  };
}
