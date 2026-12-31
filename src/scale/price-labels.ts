import type { PriceRange } from './price-axis.ts';
import { keptFormat } from './kept-format.ts';

export function decimalsOf(tickSize: number): number {
  let decimals = 0;
  for (let scaled = tickSize; decimals < 20 && Math.abs(scaled - Math.round(scaled)) > scaled * 1e-9; scaled *= 10) {
    decimals++;
  }
  return decimals;
}

/** All decimals that a price has, but not its float error. `decimalsOf` lets go of what is small beside a high price. */
export function writtenDecimals(price: number): number {
  const written = Math.abs(Number(price.toPrecision(15)));
  const [digits, power] = written.toExponential().split('e') as [string, string];
  const all = Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(power));
  // The average of three fills has no end.
  return all > 8 ? decimalsOf(written) : all;
}

/** The nearest price on a tick, without float error. */
export const toTick = (price: number, tickSize: number): number =>
  Number((Math.round(price / tickSize) * tickSize).toFixed(decimalsOf(tickSize)));

/** More than this is an error in older browsers. */
export const MAX_DECIMALS = 20;

/** Of a number that is no price, such as an indicator: two more, because it can be a small part of one. */
export function valueDecimals(tickSize: number): number {
  return Math.min(MAX_DECIMALS, decimalsOf(tickSize) + 2);
}

export function priceTicks(range: PriceRange, height: number, tickSize: number, minSpacing = 40): number[] {
  const span = range.max - range.min;
  if (!(height > 0 && span > 0 && span < Infinity)) {
    return [];
  }
  const raw = (span * minSpacing) / height;
  const power = 10 ** Math.floor(Math.log10(raw));
  const nice = power * [1, 2, 5, 10].find((m) => m * power >= raw * (1 - 1e-9))!;
  const step = Math.max(1, Math.ceil(nice / tickSize - 1e-9)) * tickSize;
  const decimals = decimalsOf(tickSize);
  const first = Math.ceil(range.min / step - 1e-9);
  const last = Math.floor(range.max / step + 1e-9);
  const ticks: number[] = [];
  // Beyond this i++ changes nothing, and the loop would never end.
  if (!(Math.max(-first, last) < Number.MAX_SAFE_INTEGER)) {
    return ticks;
  }
  for (let i = first; i <= last; i++) {
    ticks.push(Number((i * step).toFixed(decimals)));
  }
  return ticks;
}

/** Every round step of the axis is a multiple of this, and the numbers stay small enough to count in it. */
export function valueStep(range: PriceRange, smallest: number): number {
  return Math.max(smallest, 10 ** (Math.floor(Math.log10(range.max - range.min)) - 3));
}

export function formatNumber(value: number, decimals: number, locale: string | undefined): string {
  const look = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  const { format, texts } = keptFormat(`${locale} ${decimals}`, () => ({
    format: new Intl.NumberFormat(locale, look),
    texts: new Map<number, string>(),
  }));
  let text = texts.get(value);
  if (text === undefined) {
    if (texts.size > 999) {
      texts.clear();
    }
    // -0.001 would be written as "-0.00".
    texts.set(value, (text = format.format(Math.abs(value) < 0.5 / 10 ** decimals ? 0 : value)));
  }
  return text;
}

/** Without a tick size rounding could make another price of it. So all digits but the float error, and no "-0". */
const formatExact = (value: number, locale: string | undefined) =>
  new Intl.NumberFormat(locale, { maximumSignificantDigits: 15 }).format(value + 0);

/** `tickSize` is undefined while no symbol is loaded. */
export function formatPrice(price: number, tickSize: number | undefined, locale: string | undefined): string {
  if (tickSize === undefined) {
    return formatExact(price, locale);
  }
  return formatNumber(price, decimalsOf(tickSize), locale);
}

/** A number that is no price, as on an axis without a format of its own. */
export function formatValue(value: number, tickSize: number | undefined, locale: string | undefined): string {
  if (tickSize === undefined) {
    return formatExact(value, locale);
  }
  return formatNumber(value, valueDecimals(tickSize), locale);
}
