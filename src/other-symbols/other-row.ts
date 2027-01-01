import { delayedText } from '../data/delayed.ts';
import type { LegendRow, OtherSymbol } from '../module-types.ts';
import { translate } from '../text.ts';
import type { Match } from '../time/match.ts';
import type { Bar, Language, PriceLabels } from '../types.ts';

export interface Quote {
  readonly price: number;
  /** Time of the other bar that the price is from. Null when it is of the period of this bar. */
  readonly from: number | null;
  /** What has a newer price than the closed last bar of the chart. */
  readonly newest: Bar | null;
}

/** What the row says at a bar, and the tag at the last one. Null where it has no price. `price` is that of the line. */
export function quoteAt(
  other: readonly Bar[],
  match: Match,
  price: number | null,
  index: number,
  isLast: boolean,
): Quote | null {
  const source = match.at(index);
  if (!source) {
    return null;
  }
  const bar = other[source.index]!;
  const shown = source.ended ? bar.close : price;
  if (shown === null) {
    return null;
  }
  const isBehind = isLast && !match.open && source.index < other.length - 1;
  return { price: shown, from: source.past || source.later ? bar.time : null, newest: isBehind ? other.at(-1)! : null };
}

export interface OtherFacts {
  readonly symbol: Pick<OtherSymbol, 'info' | 'bars' | 'status' | 'live' | 'message' | 'format'>;
  readonly missing: OtherSymbol['missing']; // for this frame, that of the symbol is from the last one
  readonly name: string; // as it was asked for
  readonly color: string;
  /** Null: it has not begun at this bar. */
  readonly quote: Quote | null;
  /** What the axis writes at this price. */
  readonly percent: string | null;
  /** Why there is no percentage in the main pane: at the base it had not begun, had ended, or something else. Null in a pane of its own. */
  readonly without: 'begun later' | 'ended' | 'other' | null;
  /** What the axis would write if there were something to count from. */
  readonly wanted: PriceLabels;
  readonly currency: string | undefined; // of the main symbol
  readonly own: LegendRow | null; // what the layer adds, null: it wants no row
  readonly language: Language;
  dateOf(time: number): string;
}

type Note = NonNullable<LegendRow['note']>;

const quiet = (text: string): Note => ({ text, kind: 'quiet' });
const error = (text: string): Note => ({ text, kind: 'error' });

/** What is wrong with a symbol or still on its way. Nothing while all is as it should be. */
export function notesOf(
  { info, status, message, live }: Pick<OtherSymbol, 'info' | 'status' | 'message' | 'live'>,
  missing: OtherSymbol['missing'],
  language: Language,
): readonly Note[] {
  if (status === 'failed') {
    return [error(message ?? '')];
  }
  if (status === 'empty') {
    return [quiet(translate(language, 'No data'))];
  }
  const loading = quiet(translate(language, 'Loading'));
  if (status === 'loading') {
    return [loading];
  }
  const waits =
    missing === 'failed' ? error(translate(language, 'Older prices are missing. Trying again')) : missing && loading;
  const late = delayedText(info, language);
  return [
    ...(waits ? [waits] : []),
    ...(live ? [] : [error(translate(language, 'Not live'))]),
    ...(late ? [quiet(late)] : []),
  ];
}

/** Null: there is nothing to say, and nobody wants to see it. */
export function otherRow(facts: OtherFacts): LegendRow | null {
  const { symbol, missing, name, color, quote, percent, without, wanted, currency, own, language, dateOf } = facts;
  const { info, status, bars, format } = symbol;
  const row = (said: readonly Note[], values: readonly LegendRow['values'][number][] = []): LegendRow => {
    const kind = said.some(({ kind }) => kind === 'error') ? 'error' : 'quiet';
    return {
      ...own,
      key: 'other', // the name can come later, and the buttons stay
      always: !own || own.always || said.length > 0 || without === 'other',
      label: info?.name ?? name,
      values: [...values, ...(own?.values ?? [])],
      note: said.length ? { text: said.map(({ text }) => text).join(' · '), kind } : own?.note,
    };
  };
  const notes = notesOf(symbol, missing, language);
  if (status !== 'ready') {
    return row(notes);
  }
  if (missing && without) {
    return row(notes.slice(0, 1));
  }
  if (!quote || without === 'begun later') {
    return row([quiet(translate(language, 'First price: {bar}', { bar: dateOf(bars[0]!.time) }))]);
  }
  if (without === 'ended') {
    return row([quiet(translate(language, 'Last price: {bar}', { bar: dateOf(bars.at(-1)!.time) }))]);
  }

  const { price, from, newest } = quote;
  if (!own && !notes.length && !without && from === null) {
    return null;
  }
  const plain = (text: string) => ({ text, color: 'currentColor' });
  return row(notes, [
    ...(percent !== null
      ? [{ text: percent, color }]
      : without
        ? [plain(wanted === 'index' ? translate(language, 'No index') : translate(language, 'No percentage'))]
        : []),
    { ...plain(format(price)), extra: percent !== null },
    ...(info?.currency && info.currency !== currency ? [plain(info.currency)] : []),
    ...(from !== null ? [plain(dateOf(from))] : []),
    ...(newest
      ? [
          plain(
            translate(language, 'newest {price}, {date}', { price: format(newest.close), date: dateOf(newest.time) }),
          ),
        ]
      : []),
  ]);
}
