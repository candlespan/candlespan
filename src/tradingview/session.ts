import { sessionCalendar, type Hours, type Schedule, type SessionCalendar } from '../building/calendar.ts';

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;

/** Null for a format that is not supported: a missing interval is better than wrong bars. */
export function parseSession(
  session: string,
  corrections: string | undefined,
  timezone: string,
): SessionCalendar | null {
  const schedule = parseSchedule(session, corrections);
  return schedule && sessionCalendar(schedule, timezone);
}

export function parseSchedule(session: string, corrections: string | undefined): Schedule | null {
  const [, first, hours, last] = /^(?:([1-7]);)?([^;]+)(?:;([1-7]))?$/.exec(session) ?? [];
  if (!hours || (first && last)) {
    return null;
  }
  const week = parseWeek(hours);
  const corrected = parseCorrections(corrections);
  if (!week || !corrected) {
    return null;
  }
  return { firstDay: Number(first ?? last ?? 2), week, corrections: corrected };
}

/** `hours:days|hours:days`. Hours without days are for Monday to Friday, unless another part names the day. */
function parseWeek(text: string): Map<number, Hours[]> | null {
  const week = new Map<number, Hours[]>();
  let weekdays: Hours[] | null = null;
  for (const part of (text === '24x7' ? '0000-0000:1234567' : text).split('|')) {
    const [, list = '', days] = /^([^:]+)(?::([1-7]+))?$/.exec(part) ?? [];
    const hours = parseHours(list);
    if (!hours) {
      return null;
    }
    if (!days) {
      if (weekdays) {
        return null;
      }
      weekdays = hours;
    }
    for (const day of days ?? '') {
      if (week.has(Number(day))) {
        return null;
      }
      week.set(Number(day), hours);
    }
  }
  for (let day = 2; weekdays && day <= 6; day++) {
    if (!week.has(day)) {
      week.set(day, weekdays);
    }
  }
  return week;
}

/** `hours:YYYYMMDD,YYYYMMDD;hours:YYYYMMDD` */
function parseCorrections(text: string | undefined): Map<string, Hours[]> | null {
  const corrections = new Map<string, Hours[]>();
  for (const part of text ? text.split(';') : []) {
    const [, list = '', dates = ''] = /^([^:]+):(\d{8}(?:,\d{8})*)$/.exec(part) ?? [];
    const hours = parseHours(list);
    if (!hours) {
      return null;
    }
    for (const date of dates.split(',')) {
      corrections.set(date, hours);
    }
  }
  return corrections;
}

/** `HHMM-HHMM,HHMM-HHMM`, the earliest first: a day opens with that one. */
function parseHours(list: string): Hours[] | null {
  const hours = list.split(',').map(parseRange);
  return hours.every((range) => range !== null) ? hours.sort((a, b) => a.start - b.start) : null;
}

const RANGE = /^((?:[0-3]\d|4[0-7])[0-5]\d)(F[1-6]?)?-((?:[0-3]\d|4[0-7])[0-5]\d)(F[1-6]?)?$/;

function parseRange(text: string): Hours | null {
  const [, from, startBack, to, endBack] = RANGE.exec(text) ?? [];
  if (!from || !to) {
    return null;
  }
  let start = clockTime(from, startBack);
  let end = clockTime(to, endBack);
  if (start >= end && !startBack && !endBack) {
    if (start === 0) {
      end += DAY;
    }
    // Overnight: the session starts on the day before its trading day.
    else {
      start -= DAY;
    }
  }
  return start < end ? { start, end } : null;
}

/** `F` is one day earlier, `F3` is three. */
function clockTime(hhmm: string, back: string | undefined): number {
  const minutes = Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2));
  return minutes * MINUTE - (back ? Number(back.slice(1) || 1) * DAY : 0);
}
