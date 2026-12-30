import { formatNumber } from '../scale/price-labels.ts';

/**
 * A number as a trader types it: with the decimal sign of the language, and never with a separator of thousands, which
 * could be read as the decimal sign. Other texts stay what they are.
 */
export function writeNumber(value: number | string, locale: string | undefined): string {
  return formatNumber(1.5, 1, locale).includes(',') ? String(value).replace('.', ',') : String(value);
}
