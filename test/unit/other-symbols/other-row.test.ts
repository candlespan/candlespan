// What the row of another symbol says: which number, from when, and what is wrong.
import { expect, test } from 'vitest';
import { pl } from '../../../src/i18n/pl.ts';
import { otherRow, quoteAt, type OtherFacts } from '../../../src/other-symbols/other-row.ts';
import { matchBars } from '../../../src/time/match.ts';
import { bar } from '../../helpers/bars.ts';

const DAY = 86_400_000;
const at = (day: number) => Date.UTC(2026, 2, day);
const days = (closes: Record<number, number>) =>
  Object.entries(closes).map(([day, close]) => bar(at(Number(day)), close));
const dateOf = (time: number) => new Date(time).toJSON().slice(0, 10);

/** The quote at a day of the chart, whose days are 9 to 13 March 2026, a Friday. */
function quote(closes: Record<number, number>, day: number, now = at(13) + DAY / 2, timezone = 'Etc/UTC') {
  const bars = days({ 9: 1, 10: 1, 11: 1, 12: 1, 13: 1 });
  const other = days(closes);
  const match = matchBars(bars, other, { interval: '1D', timezone }, now);
  const source = match.at(day - 9);
  const found = quoteAt(other, match, source && !source.ended ? other[source.index]!.close : null, day - 9, day === 13);
  return found && [found.price, found.from && dateOf(found.from), found.newest?.close ?? null];
}

test('its own bar, and a day off with the day that its price is from', () => {
  const closes = { 9: 5, 10: 6, 12: 8, 13: 9 };
  expect(quote(closes, 10)).toEqual([6, null, null]);
  expect(quote(closes, 11)).toEqual([6, '2026-03-10', null]);
});

test('one that has ended says its last price and the day of it, one that has not begun nothing', () => {
  expect(quote({ 9: 5, 10: 6 }, 13)).toEqual([6, '2026-03-10', null]);
  expect(quote({ 12: 8, 13: 9 }, 10)).toBeNull();
});

test('Friday evening in New York, and a coin is in its Saturday already: its price has that day', () => {
  const evening = at(14) + 2 * 3_600_000;
  expect(quote({ 13: 9, 14: 10 }, 13, evening, 'America/New_York')).toEqual([10, '2026-03-14', null]);
  expect(quote({ 12: 8, 13: 9 }, 13, evening, 'America/New_York')).toEqual([9, null, null]);
});

test('the last bar is closed and it trades on: also the newest price', () => {
  const closes = { 12: 8, 13: 9, 14: 10, 15: 11 };
  expect(quote(closes, 13, at(15) + 1)).toEqual([9, null, 11]);
  expect(quote(closes, 12, at(15) + 1)).toEqual([8, null, null]);
});

const own = { label: '', values: [], actions: [] };
const ready = {
  info: { id: 'SPX', name: 'S&P 500', tickSize: 0.01, timezone: 'Etc/UTC', intervals: [], currency: 'USD' },
  bars: days({ 9: 5, 12: 6 }),
  ...({ status: 'ready', live: true, message: null, format: (price: number) => price.toFixed(2) } as const),
};
type Changes = Partial<Omit<OtherFacts, 'symbol'>> & { symbol?: Partial<OtherFacts['symbol']> };

/** The whole row as one text, with a ! for `always`, and the kind of its note. */
function said({ symbol, ...changes }: Changes = {}): string | null {
  const row = otherRow({
    symbol: { ...ready, ...symbol },
    missing: null,
    name: 'SPX',
    color: 'red',
    quote: { price: 6, from: null, newest: null },
    percent: '+20.00%',
    without: null,
    wanted: 'percent',
    currency: 'USD',
    own,
    language: { locale: 'en-GB' },
    dateOf,
    ...changes,
  });
  if (!row) {
    return null;
  }
  expect(row.key).toBe('other');
  return `${row.always ? '!' : ''}${[row.label, ...row.values.map(({ text }) => text)].join(' ')}${row.note ? ` | ${row.note.kind}: ${row.note.text}` : ''}`;
}

const late = { ...ready.info, delayed: 900_000 };
const later = { percent: null, without: 'begun later' } as const;

test.each<[string, Changes]>([
  ['S&P 500 +20.00% 6.00', {}],
  [
    '!SPX | error: Unknown symbol',
    { symbol: { status: 'failed', info: null, message: 'Unknown symbol', live: false }, quote: null, ...later },
  ],
  ['!S&P 500 | quiet: No data', { symbol: { status: 'empty', bars: [] }, quote: null, ...later }],
  ['!SPX | quiet: Loading', { symbol: { status: 'loading', info: null, bars: [] }, quote: null, ...later }],
  ['!S&P 500 | quiet: Loading', { missing: 'loading', ...later }],
  ['!S&P 500 | error: Older prices are missing. Trying again', { missing: 'failed', ...later }],
  ['!S&P 500 | quiet: First price: 2026-03-09', { quote: null }],
  ['!S&P 500 | quiet: First price: 2026-03-09', later],
  ['!S&P 500 | quiet: Last price: 2026-03-12', { percent: null, without: 'ended' }],
  ['!S&P 500 No percentage 6.00', { percent: null, without: 'other' }],
  ['S&P 500 +20.00% 6.00 2026-03-10', { quote: { price: 6, from: at(10), newest: null } }],
  ['S&P 500 +20.00% 6.00 newest 7.00, 2026-03-15', { quote: { price: 6, from: null, newest: bar(at(15), 7) } }],
  ['!S&P 500 +20.00% 6.00 | error: Not live', { symbol: { live: false } }],
  ['!S&P 500 +20.00% 6.00 | quiet: Delayed by 15 mins', { symbol: { info: late } }],
  ['!S&P 500 +20.00% 6.00 | error: Not live · Delayed by 15 mins', { symbol: { info: late, live: false } }],
  ['S&P 500 +20.00% 6.00 USD', { currency: 'EUR' }],
  ['!S&P 500 No index 6.00', { percent: null, without: 'other', wanted: 'index' }],
  // In a pane of its own.
  ['S&P 500 6.00', { percent: null }],
  ['!S&P 500 6.00 | error: Loading · Not live', { percent: null, missing: 'loading', symbol: { live: false } }],
])('%s', (expected, changes) => {
  expect(said(changes)).toBe(expected);
});

test('nobody wants the row: it is there while something is wrong or missing', () => {
  expect(said({ own: null })).toBeNull();
  expect(said({ own: null, symbol: { live: false } })).toBe('!S&P 500 +20.00% 6.00 | error: Not live');
  expect(said({ own: null, quote: { price: 6, from: at(10), newest: null } })).toBe('!S&P 500 +20.00% 6.00 2026-03-10');
  expect(said({ own: null, ...later })).toBe('!S&P 500 | quiet: First price: 2026-03-09');
});

test('in Polish', () => {
  expect(said({ language: pl, percent: null, without: 'other' })).toBe('!S&P 500 Bez procentów 6.00');
  expect(said({ language: pl, percent: null, without: 'other', wanted: 'index' })).toBe('!S&P 500 Bez indeksu 6.00');
});
