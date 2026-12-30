import { toZoned } from '../scale/time-zone.ts';
import type { ScriptBar } from '../script/sdk.ts';

export type BarCalendar = Pick<ScriptBar, 'date' | 'hour' | 'minute' | 'weekday' | 'newDay' | 'newWeek' | 'newMonth'>;
/** `before`: the time of the bar before, NaN at the first one. */
export type Calendar = (time: number, before: number) => BarCalendar;

/** The sealing takes the name away. */
const { Date } = globalThis;

const MINUTE = 60_000;
const DAY = 86_400_000;

/** What the clock of the exchange shows, whatever clock the computer has. */
export function calendarOf(timezone: string, interval: string): Calendar {
  // A bar of a day, a week or a month lies at midnight UTC of its day, in every zone.
  const zone = /[DWM]$/.test(interval) ? 'UTC' : timezone;
  const dayOf = (time: number) => Math.floor(toZoned(time, zone) / DAY);
  // 1970 began on a Thursday.
  const weekOf = (day: number) => Math.floor((day + 3) / 7);
  let last = NaN;
  let date = '';
  const dateOf = (day: number) => {
    if (day !== last) date = new Date(day * DAY).toISOString().slice(0, 10);
    last = day;
    return date;
  };
  return (time, before) => {
    const day = dayOf(time);
    const minutes = Math.floor((toZoned(time, zone) - day * DAY) / MINUTE);
    // The first one begins a day, a week and a month.
    const dayBefore = Number.isNaN(before) ? -Infinity : dayOf(before);
    const newWeek = weekOf(day) !== weekOf(dayBefore);
    const newMonth =
      dayBefore === -Infinity || (day !== dayBefore && dateOf(day).slice(0, 7) !== dateOf(dayBefore).slice(0, 7));
    return {
      ...{
        date: dateOf(day),
        hour: Math.floor(minutes / 60),
        minute: minutes % 60,
        weekday: day + 4 - weekOf(day) * 7,
      },
      ...{ newDay: day !== dayBefore, newWeek, newMonth },
    };
  };
}
