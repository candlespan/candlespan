import type { ModuleChart } from '../module-types.ts';
import { keptFormat } from '../scale/kept-format.ts';
import { formatPrice } from '../scale/price-labels.ts';
import { formatTime } from '../scale/time-labels.ts';
import { toZoned } from '../scale/time-zone.ts';
import { DAY } from './days.ts';
import type { Fact, MarketMoment, MarketPhase, MarketState } from './types.ts';

const MINUTE = 60_000;

export interface Words {
  readonly text: ModuleChart['text'];
  readonly locale: string | undefined;
}

export const dayIn = (time: number, zone: string) => Math.floor(toZoned(time, zone) / DAY) * DAY;
/** '09:30' */
export const clockIn = (time: number, zone: string) => new Date(toZoned(time, zone)).toISOString().slice(11, 16);

const formatDay = (day: number, look: Intl.DateTimeFormatOptions, locale: string | undefined) =>
  keptFormat(
    `market ${locale} ${Object.keys(look).join()}`,
    () => new Intl.DateTimeFormat(locale, { ...look, timeZone: 'UTC', calendar: 'gregory' }),
  ).format(day);
/** 'Mon' */
export const weekday = (day: number, { locale }: Words) => formatDay(day, { weekday: 'short' }, locale);
/** 'Mon, Dec 28' */
export const dateOf = (day: number, { locale }: Words) =>
  formatDay(day, { weekday: 'short', month: 'short', day: 'numeric' }, locale);

/** Without its day if that is today. `isLong`: with the date, where there is room. */
export function momentIn(time: number, zone: string, now: number, words: Words, isLong: boolean): string {
  const [day, today] = [dayIn(time, zone), dayIn(now, zone)];
  if (day === today) {
    return clockIn(time, zone);
  }
  if (isLong) {
    return `${dateOf(day, words)}, ${clockIn(time, zone)}`;
  }
  if (Math.abs(day - today) < 7 * DAY) {
    return `${weekday(day, words)} ${clockIn(time, zone)}`;
  }
  return formatTime(time, '1m', zone, words.locale, 'short');
}

/** '2 days 22 hr', '2 hr 2 min': the two largest units. A minute that has begun counts. */
export function duration(milliseconds: number, { locale }: Words): string {
  const minutes = Math.max(1, Math.ceil(milliseconds / MINUTE));
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24];
  const parts: [number, string][] = days
    ? [
        [days, 'day'],
        [hours, 'hour'],
      ]
    : [
        [hours, 'hour'],
        [minutes % 60, 'minute'],
      ];
  return parts
    .filter(([count]) => count)
    .map(([count, unit]) =>
      keptFormat(
        `unit ${locale} ${unit}`,
        () => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }),
      ).format(count),
    )
    .join(' ');
}

/** 'Eastern Time' */
export function zoneIn(time: number, zone: string, { locale }: Words): string {
  const format = keptFormat(
    `zone ${locale} ${zone}`,
    () => new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'longGeneric' }),
  );
  return format.formatToParts(time).find(({ type }) => type === 'timeZoneName')?.value ?? zone;
}

export function phaseName(phase: MarketPhase, { text }: Words): string {
  switch (phase) {
    case 'main':
      return text('Main session');
    case 'before':
      return text('Pre-market');
    case 'after':
      return text('After hours');
    case 'night':
      return text('Overnight');
  }
}

export function stateName({ is }: Pick<MarketState, 'is'>, words: Words): string {
  const { text } = words;
  switch (is) {
    case 'open':
      return text('Market open');
    case 'closed':
      return text('Market closed');
    case 'halted':
      return text('Trading halted');
    case 'break':
      return text('Break');
    case 'unknown':
      return text('Hours are not known');
    default:
      return phaseName(is, words);
  }
}

export interface Step {
  readonly moment: MarketMoment;
  /** `time` as it should stand in the sentence. */
  say(time: string): string;
}

/** What comes next, the first one first. The last one is the one that a trader waits for. */
export function stepsOf({ is, next, opens }: MarketState, words: Words): readonly Step[] {
  const { text } = words;
  const begin = opens && { moment: opens, say: (time: string) => text('opens {time}', { time }) };
  if (!next) {
    return begin ? [begin] : [];
  }
  if (next.what === 'back') {
    return [{ moment: next, say: (time) => text('expected back {time}', { time }) }];
  }
  if (is === 'open') {
    return [{ moment: next, say: (time) => text('closes {time}', { time }) }];
  }
  if (begin && opens.time === next.time) {
    return [begin];
  }
  const { phase } = next;
  const first = {
    moment: next,
    say: (time: string) =>
      next.what === 'ends' || !phase
        ? text('until {time}', { time })
        : text('{phase} from {time}', { phase: phaseName(phase, words), time }),
  };
  return begin ? [first, begin] : [first];
}

export interface Clocks {
  readonly now: number;
  /** Of the chart. */
  readonly zone: string;
  /** Of the device. */
  readonly own: string;
}

/** The time on the clock of the trader, and that it is his if the chart has another one at that moment. */
export function ownTime(time: number, { now, zone, own }: Clocks, words: Words): string {
  const written = momentIn(time, own, now, words, false);
  return isOtherClock(time, { zone, own }) ? words.text('{time} your time', { time: written }) : written;
}
export const isOtherClock = (time: number, { zone, own }: Pick<Clocks, 'zone' | 'own'>) =>
  toZoned(time, zone) !== toZoned(time, own);

/** What stands on the chart, or null as long as the market is certainly open. */
export function lineOf(state: MarketState | null, isSlow: boolean, clocks: Clocks, words: Words): string | null {
  const isDoubt = state ? state.is === 'open' && !state.certain : isSlow;
  if (isDoubt) {
    return words.text('Market state not certain');
  }
  if (!state || state.is === 'open') {
    return null;
  }
  const [step] = stepsOf(state, words);
  const doubt = state.certain || state.is === 'unknown' ? '' : '≈ ';
  const next = step && step.say(`${step.moment.certain ? '' : '≈ '}${ownTime(step.moment.time, clocks, words)}`);
  return [doubt + stateName(state, words), state.reason && words.text(state.reason), next].filter(Boolean).join(' · ');
}

/** A value in a row, as the chart writes it. */
export function valueOf({ value, unit }: Pick<Fact, 'value' | 'unit'>, zone: string, words: Words): string {
  const { text, locale } = words;
  if (value === null) {
    return text('Not known');
  }
  const written =
    typeof value === 'string'
      ? text(value)
      : typeof value === 'number'
        ? formatPrice(value, undefined, locale)
        : value instanceof Date
          ? formatTime(value.getTime(), '1m', zone, locale)
          : formatDay(
              Date.parse(value.day),
              { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' },
              locale,
            );
  return unit ? `${written}\u00a0${text(unit)}` : written;
}
