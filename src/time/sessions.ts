import { fromZoned, toZoned } from '../scale/time-zone.ts';
import type { SymbolInfo } from '../types.ts';
import { checkHours, readHours, type Schedule } from './hours.ts';

const DAY = 86_400_000;
/** A market that is closed for longer than this has no next session. */
const DAYS_AHEAD = 370;

export interface Session {
  /** The trading day, midnight UTC. */
  readonly day: number;
  /** Unix milliseconds UTC, like `end`. */
  readonly start: number;
  /** Exclusive. */
  readonly end: number;
}

export interface Sessions {
  readonly timezone: string;
  on(day: number): readonly Session[];
  /** The first one that ends after the time: the one that has it, or the next one. Null: none within 370 days. */
  next(time: number): Session | null;
}

/** The trading day of the calendar that a moment has on the clock of a zone, midnight UTC. */
export const dayAt = (time: number, timezone: string) => Math.floor(toZoned(time, timezone) / DAY) * DAY;

export function sessionsOf({ week, exceptions }: Pick<Schedule, 'week' | 'exceptions'>, timezone: string): Sessions {
  const kept = new Map<number, readonly Session[]>();

  const on = (day: number) => {
    let sessions = kept.get(day);
    if (!sessions) {
      const hours = exceptions.get(day) ?? week.get(new Date(day).getUTCDay()) ?? [];
      sessions = hours
        .map(({ start, end }) => ({
          day,
          start: fromZoned(day + start, timezone),
          end: fromZoned(day + end, timezone),
        }))
        // The clock can skip a whole one.
        .filter(({ start, end }) => end > start);
      kept.set(day, sessions);
    }
    return sessions;
  };

  return {
    timezone,
    on,
    next(time) {
      const today = dayAt(time, timezone);
      // Hours above 24:00 end a day late.
      for (let day = today - DAY; day <= today + DAYS_AHEAD * DAY; day += DAY) {
        const session = on(day).find(({ end }) => end > time);
        if (session) {
          return session;
        }
      }
      return null;
    },
  };
}

/** The sessions of a symbol. Null: nobody has told them, or they cannot be read. */
export const sessionsIn = ({ timezone, hours }: Pick<SymbolInfo, 'timezone' | 'hours'>): Sessions | null =>
  hours === undefined || checkHours(hours) ? null : sessionsOf(readHours(hours), timezone);
