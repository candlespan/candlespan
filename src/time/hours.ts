import { isObject } from '../tell-page.ts';
import type { TradingHours } from '../types.ts';

const DAY = 86_400_000;
const MINUTE = 60_000;

export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/**
 * One session in milliseconds from 00:00 of its trading day on the clock of the exchange. Below 0 is the evening before.
 * `end` is exclusive.
 */
export interface Hours {
  readonly start: number;
  readonly end: number;
}

export interface Schedule {
  /** 0 = Sunday. A day that is missing is closed. */
  readonly week: ReadonlyMap<number, readonly Hours[]>;
  /** By trading day, midnight UTC. */
  readonly exceptions: ReadonlyMap<number, readonly Hours[]>;
  /** From this trading day on nobody has told the exceptions. */
  readonly knownUntil: number;
}

/** Null for what is no session. */
function readSession(text: unknown): Hours | null {
  const [, startHour, startMinute, endHour, endMinute] =
    (typeof text === 'string' && /^(\d\d):([0-5]\d)-(\d\d):([0-5]\d)$/.exec(text)) || [];
  if (startHour === undefined) {
    return null;
  }
  const start = (Number(startHour) * 60 + Number(startMinute)) * MINUTE;
  const end = (Number(endHour) * 60 + Number(endMinute)) * MINUTE;
  if (start >= 2 * DAY || end > 2 * DAY || (start >= DAY && end <= start) || end - start > DAY) {
    return null;
  }
  if (end === 0 && start === 0) {
    return { start, end: DAY };
  }
  return { start: end > start ? start : start - DAY, end };
}

/** Midnight UTC of a date such as 2026-12-25, or null if the calendar does not have it. */
export function readDate(date: unknown): number | null {
  if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date)) {
    return null;
  }
  const day = Date.parse(date); // NaN for a month 13, and some browsers move 30 February into March
  return !Number.isNaN(day) && new Date(day).toISOString().startsWith(date) ? day : null;
}

/**
 * Whether its weeks begin on Sunday: that is a trading day and Saturday is none. An evening that belongs to Monday is no trading
 * day. Without hours nobody can tell, because the weeks of futures and currencies can have the date of a Sunday too.
 */
export function weekFromSunday(hours: TradingHours | undefined): boolean {
  const { sun, sat } = (hours as Partial<Exclude<TradingHours, '24/7'>> | undefined)?.week ?? {};
  return !!sun?.length && !sat?.length;
}

/** What is wrong with the sessions of one day, or null. */
export function flawOfDay(name: string, sessions: unknown): string | null {
  if (!Array.isArray(sessions)) {
    return `${name} is no list`;
  }
  let last = -Infinity;
  for (const text of sessions) {
    const session = readSession(text);
    if (!session) {
      return `${name} has ${JSON.stringify(text)}, expected a session like "09:30-16:00"`;
    }
    if (session.start < last) {
      return `${name} has "${text}" after a later one`;
    }
    last = session.end;
  }
  return null;
}

/** What is wrong with it. Null for hours that can be read, and for none. `flawOf`: for days that are more than a list. */
export function checkHours(hours: unknown, flawOf = flawOfDay): string | null {
  if (hours === undefined || hours === '24/7') {
    return null;
  }
  if (!isObject(hours) || !('week' in hours) || !isObject(hours.week)) {
    return 'expected "24/7" or a week';
  }
  const { week, exceptions } = hours as { week: Record<string, unknown>; exceptions?: unknown };
  const strange = Object.keys(week).find((day) => !(WEEKDAYS as readonly string[]).includes(day));
  if (strange !== undefined) {
    return `week has no day "${strange}"`;
  }
  const days = Object.entries(week).filter(([, sessions]) => sessions !== undefined);
  for (const [day, sessions] of days) {
    const flaw = flawOf(`week.${day}`, sessions);
    if (flaw) {
      return flaw;
    }
  }
  if (!days.some(([, sessions]) => Object.values(sessions as object).flat().length)) {
    return 'week has no session';
  }
  if (exceptions === undefined) {
    return null;
  }
  if (!isObject(exceptions) || Array.isArray(exceptions)) {
    return 'exceptions is no list of dates';
  }
  for (const [date, sessions] of Object.entries(exceptions)) {
    const flaw = readDate(date) === null ? `exceptions has no date "${date}"` : flawOf(`exceptions.${date}`, sessions);
    if (flaw) {
      return flaw;
    }
  }
  return null;
}

export const readDay = (sessions: readonly string[] = []) => sessions.map((text) => readSession(text)!);

/** Of hours that `checkHours` finds nothing wrong with. */
export function readHours(hours: TradingHours): Schedule {
  if (hours === '24/7') {
    const all = [{ start: 0, end: DAY }];
    return { week: new Map(WEEKDAYS.map((_, i) => [i, all])), exceptions: new Map(), knownUntil: Infinity };
  }
  const { week, exceptions } = hours;
  const dates = new Map(
    Object.entries(exceptions ?? {}).map(([date, sessions]) => [readDate(date)!, readDay(sessions)]),
  );
  return {
    week: new Map(WEEKDAYS.map((day, i) => [i, readDay(week[day])])),
    exceptions: dates,
    knownUntil: exceptions ? knownUntil([...dates.keys()]) : -Infinity,
  };
}

/** A list that ends with this Christmas says nothing about the next one, and one that ends in early January belongs to that winter. */
export function knownUntil(dates: readonly number[]): number {
  if (!dates.length) {
    return Infinity;
  }
  const last = Math.max(...dates);
  const date = new Date(last);
  return date.getUTCMonth() === 0 && date.getUTCDate() <= 10 ? last + DAY : Date.UTC(date.getUTCFullYear() + 1, 0, 1);
}
