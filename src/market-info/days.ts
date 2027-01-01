import { isObject } from '../tell-page.ts';
import { checkHours, flawOfDay, readDay, readHours, type Hours } from '../time/hours.ts';
import { dayAt, sessionsOf, type Sessions } from '../time/sessions.ts';
import type { TradingHours } from '../types.ts';
import type { DayPhases, MarketDay, MarketHours, MarketPhase, MarketSession, NamedDay } from './types.ts';

export const DAY = 86_400_000;
/** What goes on for longer than this has no end that is worth a word. */
export const LONGEST = 8 * DAY;
const PHASES = ['main', 'before', 'after', 'night'] as const satisfies readonly MarketPhase[];

type Day = readonly string[] | NamedDay | undefined;
const isList = (day: Day): day is readonly string[] => Array.isArray(day);
const phaseOf = (day: Day, phase: MarketPhase) => (isList(day) ? (phase === 'main' ? day : []) : (day?.[phase] ?? []));

/** What is wrong with one day that can have phases. */
function flawOfPhases(name: string, day: unknown): string | null {
  if (!isObject(day) || Array.isArray(day)) {
    return flawOfDay(name, day);
  }
  if (!('main' in day)) {
    return `${name} has no "main"`;
  }
  if ('name' in day && day.name !== undefined && typeof day.name !== 'string') {
    return `${name}.name is no text`;
  }
  const all: { text: string; hours: Hours }[] = [];
  for (const phase of PHASES) {
    const sessions = (day as Partial<DayPhases>)[phase];
    if (sessions === undefined) {
      continue;
    }
    const flaw = flawOfDay(`${name}.${phase}`, sessions);
    if (flaw) {
      return flaw;
    }
    readDay(sessions).forEach((hours, i) => all.push({ text: sessions[i]!, hours }));
  }
  all.sort((a, b) => a.hours.start - b.hours.start);
  const over = all.findIndex(({ hours }, i) => i > 0 && hours.start < all[i - 1]!.hours.end);
  return over < 0 ? null : `${name} has "${all[over]!.text}" over another phase`;
}

/** What is wrong with the hours of a source, or null. */
export function checkMarketHours(hours: unknown): string | null {
  const flaw = checkHours(hours, flawOfPhases);
  if (flaw || !isObject(hours) || !('timezone' in hours) || hours.timezone === undefined) {
    return flaw;
  }
  try {
    if (typeof hours.timezone !== 'string') {
      throw new TypeError();
    }
    new Intl.DateTimeFormat('en', { timeZone: hours.timezone });
    return null;
  } catch {
    return `unknown timezone "${String(hours.timezone)}"`;
  }
}

export interface MarketTimes {
  /** By trading day. `isUsual`: no exception stands for it. */
  on(day: number): MarketDay & { readonly isUsual: boolean };
  /** The first session of one phase, or of any, that ends after a time. Those of the main phase that touch are one. */
  next(time: number, phase?: MarketPhase): (MarketSession & { readonly day: number }) | null;
  /** The name of the closed day whose usual hours would be on now, else that of today. */
  nameAt(time: number): string | null;
  /** The trading day that a moment is in, or the date on the clock of the market while nothing is on. */
  dayOf(time: number): number;
}

/** `feed`: the hours of the datafeed. `isSure`: false for hours that only the datafeed has told. */
export function marketTimes(hours: MarketHours, timezone: string, isSure: boolean, feed: Sessions | null): MarketTimes {
  const own = hours === '24/7' ? null : hours;
  const zone = (own && 'timezone' in own && own.timezone) || timezone;
  const schedules = PHASES.map((phase) => {
    if (!own) {
      return { phase, schedule: phase === 'main' ? readHours('24/7') : null };
    }
    const days = (all: Readonly<Record<string, Day>>) =>
      Object.fromEntries(Object.entries(all).map(([key, day]) => [key, phaseOf(day, phase)]));
    return {
      phase,
      schedule: readHours({ week: days(own.week), exceptions: own.exceptions && days(own.exceptions) } as TradingHours),
    };
  }).flatMap(({ phase, schedule }) => (schedule ? { phase, schedule, sessions: sessionsOf(schedule, zone) } : []));
  const { exceptions, knownUntil } = schedules[0]!.schedule;
  const names = new Map(
    Object.entries((own?.exceptions ?? {}) as Record<string, Day>).map(([date, day]) => [
      Date.parse(date),
      (!isList(day) && day?.name) || null,
    ]),
  );
  const usual = schedules.map(({ schedule: { week } }) => sessionsOf({ week, exceptions: new Map() }, zone));

  const on: MarketTimes['on'] = (day) => {
    const sessions = schedules
      .flatMap(({ phase, sessions }) => sessions.on(day).map(({ start, end }) => ({ phase, start, end })))
      .sort((a, b) => a.start - b.start);
    const isCovered = sessions.every(({ phase, start, end }) => phase !== 'main' || isOpenThrough(feed, start, end));
    return {
      day,
      name: names.get(day) ?? null,
      certain: isSure && day < knownUntil && isCovered,
      sessions,
      isUsual: !exceptions.has(day),
    };
  };

  const next: MarketTimes['next'] = (time, phase) => {
    const found = schedules
      .filter((each) => !phase || each.phase === phase)
      .flatMap((each) => ({ phase: each.phase, session: each.sessions.next(time) }))
      .flatMap(({ phase, session }) => (session ? { phase, ...session } : []))
      .sort((a, b) => a.start - b.start)[0];
    if (!found || found.phase !== 'main') {
      return found ?? null;
    }
    const main = schedules[0]!.sessions;
    let { end } = found;
    while (end - time <= LONGEST) {
      const after = main.next(end);
      if (after?.start !== end) {
        break;
      }
      end = after.end;
    }
    return { ...found, end };
  };

  return {
    on,
    next,
    nameAt(time) {
      const today = dayAt(time, zone);
      const days = [...names.keys()].filter((day) => Math.abs(day - today) <= 2 * DAY);
      const missed = days.find((day) =>
        usual.some((sessions) => sessions.on(day).some(({ start, end }) => start <= time && time < end)),
      );
      return names.get(missed ?? today) ?? null;
    },
    dayOf(time) {
      const today = dayAt(time, zone);
      // One that has begun on the evening before is of tomorrow, and one that goes on after midnight of yesterday.
      const session = next(time);
      return session && session.start <= time ? session.day : today;
    },
  };
}

/** Whether the datafeed has bars all the time. Without hours it has not said otherwise. */
function isOpenThrough(feed: Sessions | null, start: number, end: number): boolean {
  if (!feed) {
    return true;
  }
  for (let time = start; time < end;) {
    const session = feed.next(time);
    if (!session || session.start > time) {
      return false;
    }
    time = session.end;
  }
  return true;
}
