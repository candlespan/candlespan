import type { ModuleChart } from '../module-types.ts';
import { decimalsOf, formatNumber, MAX_DECIMALS } from '../scale/price-labels.ts';
import { formatTime, zoneName } from '../scale/time-labels.ts';
import type { Reason } from './here.ts';
import type { Alert, Crossing, Fired } from './types.ts';

export interface Words {
  readonly text: ModuleChart['text'];
  readonly locale: string | undefined;
  /** Of the clock of the chart. */
  readonly timezone: string;
}

/** All of its digits, and at least those of a price of this symbol. A price is never rounded for the eye. */
export function priceText(price: number, tickSize: number | undefined, { locale }: Pick<Words, 'locale'>): string {
  // Without the float error, which has no meaning.
  const own = decimalsOf(Math.abs(Number(price.toPrecision(15))));
  return formatNumber(
    price,
    Math.min(MAX_DECIMALS, Math.max(own, tickSize === undefined ? 0 : decimalsOf(tickSize))),
    locale,
  );
}

export function crossingText(when: Crossing, { text }: Pick<Words, 'text'>): string {
  if (when === 'up') return text('Crosses up');
  return when === 'down' ? text('Crosses down') : text('Reaches');
}

/** What has to be known before somebody relies on an alert that only this page watches. */
export const coverageText = ({ text }: Pick<Words, 'text'>) =>
  text('Only while this page is open and shows this symbol. Prices can be missed.');

export function reasonText(reason: Reason, { text }: Pick<Words, 'text'>): string | null {
  if (reason === 'check') return text('Prices have changed since. Check the price');
  if (reason === 'unsure') return text('Cannot be compared with the prices of then. Check the price');
  if (reason === 'failing') return text('Not watched: no prices come. Trying again');
  if (reason === 'unsaved') return text('Has reached its price, but this cannot be saved. Trying again');
  if (reason === 'waiting') return text('Waiting for prices');
  if (reason === 'missed') return text('The price was there while nobody watched. Waits for the next time');
  return reason === 'elsewhere' ? text('Open this chart to watch here') : null;
}

/** "ACME reached 103.00" */
export const firedTitle = (symbol: string, { rule }: Alert, tickSize: number | undefined, words: Words) =>
  words.text('{symbol} reached {price}', { symbol, price: priceText(rule.price, tickSize, words) });

/** For the chart: whoever does not open the list would never know. */
export const stoppedText = ({ text }: Pick<Words, 'text'>) => text('An alert is not watched now. The list says why');

export const missedText = ({ text }: Pick<Words, 'text'>) =>
  text('A price was reached while nobody watched. The list says which');

/** "ACME reached 103.00, but this cannot be saved. Trying again" */
export const notStoredText = (symbol: string, { rule }: Alert, tickSize: number | undefined, words: Words) =>
  words.text('{symbol} reached {price}, but this cannot be saved. Trying again', {
    symbol,
    price: priceText(rule.price, tickSize, words),
  });

/** "At 103.20, Dec 28, 14:06:12 UTC" */
export function firedText({ price, time }: Fired, tickSize: number | undefined, words: Words): string {
  const { text, locale, timezone } = words;
  return text('At {price}, {time}', {
    price: priceText(price, tickSize, words),
    time: `${formatTime(time, '1s', timezone, locale)} ${zoneName(time, '1s', timezone, locale)}`,
  });
}
