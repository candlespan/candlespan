import { keptFormat } from '../scale/kept-format.ts';
import { translate } from '../text.ts';
import type { Language, SymbolInfo } from '../types.ts';

type Delayed = SymbolInfo['delayed'];

/** What the datafeed says. Anything that is no delay but is there counts as one that nobody knows: to hide it would be worse. */
export function readDelayed(delayed: unknown): Delayed {
  if (delayed === 'end-of-day' || (typeof delayed === 'number' && delayed > 0 && delayed < Infinity)) {
    return delayed;
  }
  return delayed || Number.isNaN(delayed) ? true : undefined;
}

/** For a trader, next to the prices. Empty for prices that come at once. Rounded up, so that they never look newer than they are. */
export function delayedText(info: Pick<SymbolInfo, 'delayed'> | null | undefined, language: Language): string {
  const delayed = info?.delayed;
  if (!delayed) {
    return '';
  }
  if (delayed === 'end-of-day') {
    return translate(language, 'End-of-day prices');
  }
  if (delayed === true) {
    return translate(language, 'Delayed prices');
  }
  const { locale } = language;
  const [length, unit] = delayed < 60_000 ? [1000, 'second'] : [60_000, 'minute'];
  const format = keptFormat(
    `unit ${locale} ${unit}`,
    () => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }),
  );
  return translate(language, 'Delayed by {time}', { time: format.format(Math.ceil(delayed / length)) });
}
