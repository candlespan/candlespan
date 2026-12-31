import { keptFormat } from './kept-format.ts';
import type { PriceAxis } from './price-axis.ts';
import { MAX_DECIMALS, priceTicks, valueStep } from './price-labels.ts';

/** The only formula for a change. The price of another symbol goes in times its factor. 8.41 for 8.41 %. */
export const percentOf = (price: number, base: number): number => (price / base - 1) * 100;

/** The only formula for an index: 108.41 for a price that is 8.41 % above the base. */
export const indexOf = (price: number, base: number): number => (price / base) * 100;

/** '+8.41%', in the way of the locale. 0 has no sign, and neither has what is rounded to 0. */
export function percentText(percent: number, digits: number, locale: string | undefined): string {
  const look = {
    style: 'percent',
    signDisplay: 'exceptZero',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  } as const;
  return keptFormat(`% ${locale} ${digits}`, () => new Intl.NumberFormat(locale, look)).format(percent / 100);
}

interface Ticks {
  readonly prices: number[];
  /** How many decimals tell them apart. */
  readonly digits: number;
}

/** Round percentages, at least `spacing` pixels apart. */
export const percentTicks = (axis: PriceAxis, base: number, spacing: number): Ticks =>
  ticksOf(
    axis,
    spacing,
    100,
    (price) => percentOf(price, base),
    (tick) => base * (1 + tick / 100),
  );

/** As `percentTicks`, round in the index and not in percent. */
export const indexTicks = (axis: PriceAxis, base: number, spacing: number): Ticks =>
  ticksOf(
    axis,
    spacing,
    0,
    (price) => indexOf(price, base),
    (tick) => base * (tick / 100),
  );

/** `offset`: how much is missing until the values grow as the prices do. */
function ticksOf(
  { range, height, logarithm }: PriceAxis,
  spacing: number,
  offset: 0 | 100,
  to: (price: number) => number,
  from: (tick: number) => number,
): Ticks {
  const shown = { min: to(range.min), max: to(range.max) };
  const step = valueStep(shown, 0);
  // A logarithm leaves out a tick that is no multiple of its step. The lowest ones are the closest: next to +30,000,000 %
  // the step of the whole range would leave only 0 %. And far above the base each percentage is a round number less 100.
  const finest = Math.min(step, offset || step, valueStep({ min: -offset, max: shown.min }, 0));
  const ticks = logarithm
    ? logarithm.ticks(shown, height, finest, spacing, offset).filter((tick) => tick >= shown.min && tick <= shown.max)
    : priceTicks(shown, height, step, spacing);
  // Not `decimalsOf`: it takes 1e-9 of a number for a float error, and near -100 % two ticks can differ by less.
  let digits = 0;
  const inexact = (tick: number) => Math.abs(Number(tick.toFixed(digits)) - tick) > Math.abs(tick) * 1e-15;
  while (digits < MAX_DECIMALS && ticks.some(inexact)) {
    digits++;
  }
  return { prices: ticks.map(from), digits };
}
