import { isCalendarInterval, parseInterval } from '../interval.ts';
import { toZoned } from './time-zone.ts';
import type { Interval } from '../types.ts';
import { keptFormat } from './kept-format.ts';

export interface TimeTick {
  index: number;
  label: string;
}

/** Bars, or bars with the places after them. */
export interface Times {
  readonly length: number;
  at(index: number): { readonly time: number } | undefined;
}

/** CSS pixels between two labels: no text of ours is wider. */
export const TICK_SPACING = 80;

const M = 60_000,
  H = 60 * M,
  D = 24 * H;
// Lightest first, and each one is a multiple of the one before it. Month and year come after these; their lengths vary.
const PERIODS = [M, 5 * M, 15 * M, 30 * M, H, 3 * H, 6 * H, 12 * H, D, 7 * D];
const YEAR = PERIODS.length + 2;
const MONTH = YEAR - 1;
const DAY = PERIODS.length - 1;
// Where years stand close together, those that divide by more of these go first: 2020 before 2022, and that before 2021.
// If all were the same, the first loaded bar would decide, and the labels would jump with each older page.
const ROUND = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

/** The largest unit that starts between two zoned times. */
function weightOf(previous: number, time: number): number {
  if (Math.floor(time / D) !== Math.floor(previous / D)) {
    const a = new Date(previous);
    const b = new Date(time);
    const year = b.getUTCFullYear();
    if (a.getUTCFullYear() !== year) {
      return YEAR + ROUND.filter((each) => year % each === 0).length;
    }
    if (a.getUTCMonth() !== b.getUTCMonth()) {
      return MONTH;
    }
  }
  // 1970-01-01 was a Thursday: three days more make the weeks start on Monday.
  // Where a period does not begin, no longer one does, so most bars need only a step or two.
  let weight = 0;
  while (
    weight < PERIODS.length &&
    Math.floor((time + 3 * D) / PERIODS[weight]!) !== Math.floor((previous + 3 * D) / PERIODS[weight]!)
  ) {
    weight++;
  }
  return weight;
}

const DATE_PARTS = {
  day: { day: 'numeric' },
  month: { month: 'short' },
  year: { year: 'numeric' },
  full: { day: 'numeric', month: 'short', year: 'numeric' },
  short: { day: 'numeric', month: 'short' },
  whole: { month: 'short', year: 'numeric' },
} as const;

/** `time` is already zoned, so the formatter reads it as UTC. */
function formatDate(time: number, parts: keyof typeof DATE_PARTS, locale: string | undefined): string {
  // Boundaries are Gregorian, so the labels must be too.
  const look = { ...DATE_PARTS[parts], timeZone: 'UTC', calendar: 'gregory' };
  return keptFormat(`${locale} ${parts}`, () => new Intl.DateTimeFormat(locale, look)).format(time);
}

// Not Intl: some locales write '14.00' or use other digits.
function formatClock(time: number, seconds: boolean): string {
  return new Date(time).toISOString().slice(11, seconds ? 19 : 16);
}

export function timeTicks(
  bars: Times,
  from: number,
  to: number,
  barWidth: number,
  interval: Interval,
  timezone: string,
  locale: string | undefined,
  minSpacing = TICK_SPACING,
): TimeTick[] {
  const calendar = isCalendarInterval(interval);
  // D, W and M bars are midnight UTC of the trading day.
  const zone = calendar ? 'UTC' : timezone;
  const base = parseInterval(interval).unit === 'M' ? MONTH : calendar ? DAY : 0;
  const gap = Math.max(1, Math.ceil(minSpacing / barWidth));

  // A bar heavier than everything closer than `gap` is always labeled and cuts the placement in two.
  // With one such bar on each side of the view, the result does not depend on where the view starts. The one before it
  // must not be in view itself: only what is in front of a label tells whether that label has to say the day.
  let first = 0;
  let count = 0;
  let times: number[] = [];
  let weights = new Uint8Array(0);
  const isCut = (i: number) => {
    for (let j = Math.max(0, i - gap + 1); j < Math.min(count, i + gap); j++) {
      if (j !== i && weights[j]! >= weights[i]!) {
        return false;
      }
    }
    return true;
  };
  for (let margin = 4 * gap; ; margin *= 4) {
    first = Math.max(0, from - margin);
    const last = Math.min(bars.length - 1, to + margin);
    count = Math.max(0, last - first + 1);
    times = new Array<number>(count);
    weights = new Uint8Array(count);
    let previous = first > 0 ? toZoned(bars.at(first - 1)!.time, zone) : undefined;
    for (let i = 0; i < count; i++) {
      const time = (times[i] = toZoned(bars.at(first + i)!.time, zone));
      // The first bar of all begins its year if it is a January.
      const begins = previous ?? (base === MONTH && new Date(time).getUTCMonth() === 0 ? time - 1 : undefined);
      weights[i] = begins === undefined ? base : Math.max(base, weightOf(begins, time));
      previous = time;
    }
    let cutBefore = first === 0;
    for (let i = from - 1 - first; !cutBefore && i >= gap - 1; i--) {
      cutBefore = isCut(i);
    }
    let cutAfter = last === bars.length - 1;
    for (let i = to - first; !cutAfter && i <= count - gap; i++) {
      cutAfter = isCut(i);
    }
    if (cutBefore && cutAfter) {
      break;
    }
  }

  const blocked = new Uint8Array(count);
  const placed = new Uint8Array(count);
  const ofWeight = Array.from({ length: YEAR + ROUND.length + 1 }, (): number[] => []);
  for (let i = 0; i < count; i++) {
    ofWeight[weights[i]!]!.push(i);
  }
  for (const i of ofWeight.reverse().flat()) {
    if (blocked[i]) {
      continue;
    }
    blocked.fill(1, Math.max(0, i - gap + 1), i + gap);
    placed[i] = 1;
  }

  const ticks: TimeTick[] = [];
  // A clock time in a day without a label would seem to belong to the day before, so the first one says the day instead.
  // A day in a month without a label would seem to belong to the month before, so nothing lighter follows until the next
  // one that has its label.
  // shortcut: a full month right after one of a few days, as of a suspended share, has no labels until its beginning is
  // far out of view. If that is seen, its first label has to say the month.
  let missing = 0;
  for (let i = 0; i < count; i++) {
    const weight = weights[i]!;
    let unit = Math.min(weight, weight < MONTH ? DAY : YEAR); // a week begins like any other day
    if (placed[i] && missing === DAY) {
      unit = Math.max(unit, DAY);
    }
    if (unit < missing) {
      continue;
    }
    if (unit >= DAY) {
      missing = placed[i] ? 0 : unit;
    }
    if (!placed[i] || first + i < from || first + i > to) {
      continue;
    }
    const time = times[i]!;
    const label =
      unit === YEAR
        ? formatDate(time, 'year', locale)
        : unit === MONTH
          ? formatDate(time, 'month', locale)
          : unit === DAY
            ? formatDate(time, 'day', locale)
            : formatClock(time, time % 60_000 !== 0);
    ticks.push({ index: first + i, label });
  }
  return ticks;
}

/** Of a bar, as in the tag of the crosshair. 'short' is without the year, 'needed' has it if it is not the one that it is now. */
export function formatTime(
  time: number,
  interval: Interval,
  timezone: string,
  locale: string | undefined,
  length: 'full' | 'short' | 'needed' = 'full',
): string {
  const isCalendar = isCalendarInterval(interval);
  const zoned = isCalendar ? time : toZoned(time, timezone); // a day is midnight UTC already
  const yearOf = (at: number) => new Date(at).getUTCFullYear();
  const isThisYear = () => yearOf(zoned) === yearOf(toZoned(Date.now(), timezone));
  const date = length !== 'needed' ? length : isThisYear() ? 'short' : 'full';
  if (isCalendar) {
    return formatDate(time, date, locale);
  }
  const seconds = parseInterval(interval).unit === 's';
  return `${formatDate(zoned, date, locale)}, ${formatClock(zoned, seconds)}`;
}

/** Of a bar, as the page writes it at the crosshair, or else `ours`. */
export const pageTime = (
  timeAxis: false | { readonly format?: ((time: number, kind: 'tick' | 'crosshair') => string) | undefined },
  time: number,
  ours: () => string,
): string => (timeAxis && timeAxis.format ? String(timeAxis.format(time, 'crosshair')) : ours());

/**
 * A bar in a sentence: 'Mar 12, 2026', with its time within a day, 'Feb 2026' for a month. A week has its day, and the
 * sentence says that it is a week.
 */
export const formatBar = (time: number, interval: Interval, timezone: string, locale: string | undefined): string =>
  parseInterval(interval).unit === 'M'
    ? formatDate(time, 'whole', locale)
    : formatTime(time, interval, timezone, locale);

/** The name of the zone at that time, such as `UTC` or `EST`. '' for bars of a day or longer, which have a date alone. */
export function zoneName(time: number, interval: Interval, timezone: string, locale: string | undefined): string {
  if (isCalendarInterval(interval)) {
    return '';
  }
  const format = keptFormat(
    `${locale} ${timezone}`,
    () => new Intl.DateTimeFormat(locale, { timeZone: timezone, timeZoneName: 'short' }),
  );
  return format.formatToParts(time).find(({ type }) => type === 'timeZoneName')?.value ?? '';
}
