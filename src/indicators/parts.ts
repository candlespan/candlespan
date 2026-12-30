// What the definitions of our own indicators share.
import type { Bar } from '../types.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
export const text = (english: string) => english;

export const closesOf = (bars: readonly Bar[]) => bars.map((bar) => bar.close);
export const mediansOf = (bars: readonly Bar[]) => bars.map(({ high, low }) => (high + low) / 2);

export const ratio = (part: number, whole: number, ofNothing = 0) => (whole === 0 ? ofNothing : part / whole);

/** How far each value is from the one so many places before it. */
export const movesOf = (values: readonly number[], back = 1) =>
  values.map((value, i) => value - (values[i - back] ?? NaN));

/** The same in percent. With the sign of the move, also where prices are below 0. NaN from a price of 0. */
export const ratesOf = (values: readonly number[], back = 1) =>
  movesOf(values, back).map((move, i) => 100 * ratio(move, Math.abs(values[i - back] ?? NaN), NaN));

// Each of them can be told from the dark and from the light background, and from the candles.
export const ORANGE = '#d9730d';
export const BLUE = '#3b82f6';
export const PURPLE = '#a05cf0';
export const TEAL = '#0f9f94';
export const PINK = '#d9468f';

/** The headings of a long menu. */
export const AVERAGES = 'Averages';
export const MOMENTUM = 'Momentum';
export const TREND = 'Trend';
export const VOLATILITY = 'Volatility';
export const VOLUME = 'Volume';

// The marks let an app leave out the indicators that it does not list.

/* @__NO_SIDE_EFFECTS__ */
export function lengthOf<const Label extends string>(label: Label, length: number) {
  return { type: 'integer', label, default: length, min: 1, max: 500 } as const;
}

/* @__NO_SIDE_EFFECTS__ */
export function colorOf<const Label extends string>(label: Label, color: string) {
  return { type: 'color', label, default: color } as const;
}

/* @__NO_SIDE_EFFECTS__ */
export function widthOf<const Label extends string>(label: Label, width = 1.5) {
  return { type: 'number', label, default: width, min: 0.5, max: 10 } as const;
}

/** In percent. 0 takes the area away. */
/* @__NO_SIDE_EFFECTS__ */
export function opacityOf<const Label extends string>(label: Label, percent = 10) {
  return { type: 'integer', label, default: percent, min: 0, max: 100 } as const;
}
