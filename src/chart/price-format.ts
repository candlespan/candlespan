import { reasonOf } from '../reason-of.ts';
import { decimalsOf, formatNumber, formatPrice } from '../scale/price-labels.ts';
import type { ChartConfig } from './config.ts';

/** The format of the page threw. That is no failure of the module that may have asked for the text. */
export class FormatFailure extends Error {
  override readonly name = 'FormatFailure';
  readonly usual: string; // the price as a chart without that format writes it

  constructor(cause: unknown, usual: string) {
    super(reasonOf(cause), { cause });
    this.usual = usual;
  }
}

/** How a chart writes a price, wherever it does. */
export function priceFormat(
  { priceAxis }: Pick<ChartConfig, 'priceAxis'>,
  tickSize: number | undefined, // while no symbol is loaded
  locale: string | undefined,
): (price: number) => string {
  const format = priceAxis && priceAxis.format;
  const usual = (price: number) => formatPrice(price, tickSize, locale);
  if (!format) {
    return usual;
  }
  const decimals = tickSize === undefined ? undefined : decimalsOf(tickSize);
  return (price) => {
    try {
      // Rounded by the formatter of the usual text, because toFixed makes 1.00 of 1.005. Without the float error of a
      // computed price, which only the usual format hides, and never -0.
      const digits =
        decimals === undefined ? price.toPrecision(15) : formatNumber(price, decimals, 'en-US').replaceAll(',', '');
      return String(format(Number(digits) + 0));
    } catch (cause) {
      throw new FormatFailure(cause, usual(price));
    }
  };
}
