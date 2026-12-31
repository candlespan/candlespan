import { checkHours, readDate, readDay, WEEKDAYS } from '../time/hours.ts';
import type { TradingHours } from '../types.ts';
import type { Hours } from '../building/calendar.ts';
import type { ForeignSymbol } from './foreign-types.ts';
import { parseSchedule } from './session.ts';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

const clock = (time: number) => {
  const minutes = time / MINUTE;
  return [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':');
};

/** Null for a session that our hours cannot say, such as one that starts and ends on the evening before. */
function write(sessions: readonly Hours[]): string[] | null {
  const texts: string[] = [];
  for (const { start, end } of sessions) {
    const text = end < 0 || start < -DAY ? '' : `${clock(start < 0 ? start + DAY : start)}-${clock(end)}`;
    if (checkHours({ week: { mon: [text] } })) {
      return null;
    }
    const [read] = readDay([text]);
    if (read!.start !== start || read!.end !== end) {
      return null;
    }
    texts.push(text);
  }
  return texts;
}

/** 'YYYYMMDD' as we write it. */
const dateOf = (text: string) => `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6)}`;

/** `YYYYMMDD,YYYYMMDD`. Null: nobody has told them, or not so that anybody could read them. */
function holidaysOf(text: string | undefined): string[] | null {
  if (!text || !/^\d{8}(?:,\d{8})*$/.test(text)) {
    return null;
  }
  const dates = text.split(',').map(dateOf);
  return dates.every((date) => readDate(date) !== null) ? dates : null;
}

/**
 * The trading hours that a feed tells with its symbol. Undefined if it tells none, or some that ours cannot say. Without
 * holidays it has no `exceptions`: `corrections` can only shorten a day, and what is missing would look like a trading day.
 */
export function tradingHours({
  session = '',
  corrections,
  session_holidays,
}: Pick<ForeignSymbol, 'session' | 'corrections' | 'session_holidays'>): TradingHours | undefined {
  const schedule = parseSchedule(session, corrections);
  if (!schedule) {
    return;
  }
  const holidays = holidaysOf(session_holidays);
  if (/^(?:[1-7];)?24x7(?:;[1-7])?$/.test(session) && !corrections && !holidays) {
    return '24/7';
  }
  const days = [...schedule.week].map(([day, hours]) => [WEEKDAYS[day - 1]!, write(hours)] as const);
  const changed = [...schedule.corrections].map(([date, hours]) => [dateOf(date), write(hours)] as const);
  const told = holidays ? [...days, ...changed] : days;
  if (told.some(([, texts]) => !texts)) {
    return;
  }
  const hours = {
    week: Object.fromEntries(days),
    ...(holidays && {
      exceptions: { ...Object.fromEntries(changed), ...Object.fromEntries(holidays.map((date) => [date, []])) },
    }),
  };
  return checkHours(hours) ? undefined : (hours as TradingHours);
}
