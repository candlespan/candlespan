import type { ModuleChart } from '../module-types.ts';
import { decimalsOf, formatNumber, formatPrice, MAX_DECIMALS, writtenDecimals } from '../scale/price-labels.ts';
import { formatTime, zoneName } from '../scale/time-labels.ts';
import { priceOnChart, whenOf, type Counts, type Placed } from './groups.ts';
import type { Looks } from './looks.ts';
import type { ChartEvent } from './types.ts';

export interface Words {
  readonly text: ModuleChart['text'];
  readonly locale: string | undefined;
  /** Of the clock of the chart. It changes these texts, and never where something stands. */
  readonly timezone: string;
  readonly tickSize: number;
}

/** All of its digits, and at least those of a price of this symbol: 102.5 is 102.50, and a fill at 102.505 stays that. */
export function priceText(price: number, { tickSize, locale }: Pick<Words, 'tickSize' | 'locale'>): string {
  return formatNumber(price, Math.min(MAX_DECIMALS, Math.max(writtenDecimals(price), decimalsOf(tickSize))), locale);
}

const numberText = (value: number, { locale }: Words) => formatPrice(value, undefined, locale);

/** "Bought 3 shares at 102.50". For news and the kinds of the page it is the headline. */
export function titleOf(event: ChartEvent, words: Words): string {
  const { text } = words;
  switch (event.kind) {
    case 'trade': {
      const { side, quantity, price } = event;
      const about = {
        quantity: `${numberText(quantity.units, words)} ${quantity.unit}`,
        price: priceText(price, words),
      };
      return side === 'buy' ? text('Bought {quantity} at {price}', about) : text('Sold {quantity} at {price}', about);
    }
    case 'dividend':
      return text('Dividend of {amount}', {
        amount: `${priceText(event.amount, { ...words, tickSize: 0.01 })} ${event.currency}`,
      });
    case 'earnings':
      return text('Earnings for {period}', { period: event.period });
    case 'split':
      return text('Split {after} for {before}', {
        after: numberText(event.after, words),
        before: numberText(event.before, words),
      });
    default:
      return event.title;
  }
}

/** The time that the page gave, also when it stands at another bar. */
export function timeOf(event: ChartEvent, { text, locale, timezone }: Words): string {
  const when = whenOf(event);
  if (!when) {
    return text('Date pending');
  }
  const { time, isDay } = when;
  if (isDay) {
    return formatTime(time, '1D', 'UTC', locale);
  }
  const interval = time % 60_000 ? '1s' : '1m';
  return `${formatTime(time, interval, timezone, locale)} ${zoneName(time, interval, timezone, locale)}`;
}

/** `now`: news of a weekend has happened already, and only what comes is upcoming. A trade never is. */
export const isUpcoming = ({ event, place, time }: Placed, now: number) =>
  place === 'later' && event.kind !== 'trade' && time > now;

/** Why it does not stand at its own time and price. Null: it does. */
export function noteOf(placed: Placed, { text }: Pick<Words, 'text'>, now: number, hasNoRoom = false): string | null {
  const { event, place } = placed;
  if (typeof place === 'object' && place?.by === 'gap') {
    return text('Before this bar');
  }
  if (typeof place === 'object' && place?.by === 'first') {
    return text('First loaded bar');
  }
  if (place === 'later') {
    return isUpcoming(placed, now) ? text('Upcoming') : text('No bar yet');
  }
  if (event.kind !== 'trade') {
    return null;
  }
  if (priceOnChart(event) === null) {
    return text('Its price on this chart is not known');
  }
  return hasNoRoom ? text('No room at its price') : null;
}

/** "Trades: 12", for several at one place. */
export function countTitle(
  { kinds, total }: Pick<Counts, 'kinds' | 'total'>,
  words: Words,
  looks: Pick<Looks, 'label'>,
): string {
  const count = numberText(total, words);
  return kinds.length === 1 ? `${looks.label(kinds[0]!)}: ${count}` : words.text('Events: {count}', { count });
}

/** What there is of them. Null: the title has said it. */
export function countDetail({ kinds, buys, sells }: Counts, words: Words, looks: Pick<Looks, 'label'>): string | null {
  if (kinds.length > 1) {
    return kinds.map((kind) => looks.label(kind)).join(', ');
  }
  return buys && sells
    ? words.text('{buys} bought, {sells} sold', { buys: numberText(buys, words), sells: numberText(sells, words) })
    : null;
}

/** What its title does not say. */
export function factsOf(event: ChartEvent, words: Words): readonly (readonly [label: string, value: string])[] {
  const { text } = words;
  if (event.kind === 'split') {
    return [
      [text('Shares before'), numberText(event.before, words)],
      [text('Shares after'), numberText(event.after, words)],
    ];
  }
  if (event.kind !== 'trade') {
    return [];
  }
  const onChart = priceOnChart(event);
  const paid = [text('Price paid'), priceText(event.price, words)] as const;
  return onChart === null || onChart === event.price
    ? [paid]
    : [paid, [text('Price on this chart'), priceText(onChart, words)]];
}
