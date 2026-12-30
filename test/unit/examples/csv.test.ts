// The example examples/gallery/csv-candlestick-chart: what it reads, what it refuses with which words, and the history that it makes.
import { expect, test } from 'vitest';
import { LARGEST, parseCsv, textOf, type Unit } from '../../../examples/gallery/csv-candlestick-chart/csv.ts';
import { historyOf, intervalOf } from '../../../examples/gallery/csv-candlestick-chart/datafeed.ts';
import { checkBars } from '../../../src/data/bars.ts';
import type { Bar } from '../../../src/types.ts';

const HEADER = 'time,open,high,low,close,volume';
const FIRST = '1767261600000,100,103,99,102,12';
const SECOND = '1767261660000,102,105,101,104,8';
const START = Date.UTC(2026, 0, 1, 10);
const BARS = [
  { time: START, open: 100, high: 103, low: 99, close: 102, volume: 12 },
  { time: START + 60_000, open: 102, high: 105, low: 101, close: 104, volume: 8 },
];
const signal = new AbortController().signal;
const csv = (...lines: string[]) => lines.join('\n');

test.each<[string, string, Unit?]>([
  ['as the sample has it', `${csv(HEADER, FIRST, SECOND)}\n`],
  ['without an end of the last line', csv(HEADER, FIRST, SECOND)],
  ['as Excel saves it: a BOM, CRLF and an empty last line', `\uFEFF${[HEADER, FIRST, SECOND].join('\r\n')}\r\n\r\n`],
  [
    'spaces around cells, and names in capitals',
    csv('Time, Open, High, Low, Close, Volume', FIRST.replaceAll(',', ' , '), SECOND),
  ],
  [
    'columns in another order',
    csv('volume,close,low,high,open,time', FIRST.split(',').reverse().join(), SECOND.split(',').reverse().join()),
  ],
  ['seconds', csv(HEADER, FIRST, SECOND).replaceAll('000,', ','), 'seconds'],
])('reads rows %s', (_, text, unit = 'milliseconds') => {
  expect(parseCsv(text, unit)).toEqual({ bars: BARS, decimals: 0 });
});

test('without the column "volume" no bar has one', () => {
  const { bars } = parseCsv(csv('time,open,high,low,close', '1767261600000,1.5,2.25,-1,1.125'), 'milliseconds');
  expect(bars).toEqual([{ time: START, open: 1.5, high: 2.25, low: -1, close: 1.125 }]);
  expect('volume' in bars[0]!).toBe(false);
});

test.each<[string, string, string, Unit?]>([
  ['nothing', ' \n', 'There are no rows.'],
  ['only a header', HEADER, 'There is no row below the header.'],
  [
    'no header',
    csv(FIRST, SECOND),
    'Line 1, column 1: "1767261600000" is not a known name. The names are time, open, high, low, close, volume.',
  ],
  [
    'a wrong column',
    csv('time,open,high,low,close,adj close', FIRST),
    'Line 1, column 6: "adj close" is not a known name. The names are time, open, high, low, close, volume.',
  ],
  ['a missing column', csv('time,open,high,close', FIRST), 'Line 1: the column "low" is missing.'],
  ['a column twice', csv('time,open,high,low,close,close', FIRST), 'Line 1, column 6: "close" is there twice.'],
  [
    'semicolons',
    csv(HEADER, FIRST).replaceAll(',', ';'),
    'Line 1: there are semicolons between the cells. Save the file with commas, and with a point in numbers such as 100.25.',
  ],
  [
    'tabs, as cells copied in Excel have them',
    csv(HEADER, FIRST).replaceAll(',', '\t'),
    'Line 1: there are tabs between the cells. Save the file with commas, and with a point in numbers such as 100.25.',
  ],
  [
    'quotes',
    csv(HEADER, FIRST, SECOND.replace('104', '"104"')),
    'Line 3: there is a quote ("). Write the cells without quotes.',
  ],
  ['an empty line between rows', csv(HEADER, FIRST, '', SECOND), 'Line 3 is empty.'],
  ['too few cells', csv(HEADER, FIRST, '1767261660000,102,105'), 'Line 3: it has 3 cells, and the header has 6.'],
  ['a comma in a price', csv(HEADER, FIRST.replace('102', '102,5')), 'Line 2: it has 7 cells, and the header has 6.'],
  ['a blank cell', csv(HEADER, FIRST, SECOND.replace(',104,', ', ,')), 'Line 3, column "close": the cell is blank.'],
  ['a blank volume', csv(HEADER, FIRST.replace(/12$/, '')), 'Line 2, column "volume": the cell is blank.'],
  [
    'a word',
    csv(HEADER, FIRST.replace('103', 'n/a')),
    'Line 2, column "high": "n/a" is not a number such as 100 or 100.25.',
  ],
  [
    'a number of another kind',
    csv(HEADER, FIRST.replace('103', '0x67')),
    'Line 2, column "high": "0x67" is not a number such as 100 or 100.25.',
  ],
  [
    'more than a number can hold',
    csv(HEADER, FIRST.replace('103', '9'.repeat(400))),
    `Line 2, column "high": "${'9'.repeat(30)}…" is not a number such as 100 or 100.25.`,
  ],
  [
    'a date',
    csv(HEADER, FIRST.replace(/^\d+/, '2026-01-01 10:00')),
    'Line 2, column "time": "2026-01-01 10:00" is not a number such as 100 or 100.25.',
  ],
  [
    'a time that a spreadsheet has shortened',
    csv(HEADER, FIRST.replace(/^\d+/, '1.76726E+12')),
    'Line 2, column "time": "1.76726E+12" has lost its last digits. In a spreadsheet, show this column as a number without decimals before you save.',
  ],
  [
    'a part of a millisecond',
    csv(HEADER, FIRST.replace(/^\d+/, '$&.5')),
    'Line 2, column "time": "1767261600000.5" is not a whole number.',
  ],
  [
    'seconds as milliseconds',
    csv(HEADER, FIRST.replace('000,', ',')),
    'Line 2, column "time": 1767261600 milliseconds are 1970-01-21 10:54:21.600Z. If the file has seconds, tick "Times are in seconds".',
  ],
  [
    'milliseconds as seconds',
    csv(HEADER, FIRST),
    'Line 2, column "time": 1767261600000 is too large for seconds. If the file has milliseconds, untick "Times are in seconds".',
    'seconds',
  ],
  [
    'microseconds',
    csv(HEADER, FIRST.replace(',', '000,')),
    'Line 2, column "time": 1767261600000000 is too large for milliseconds.',
  ],
  [
    'a time twice',
    csv(HEADER, FIRST, SECOND.replace('660000', '600000')),
    'Line 3, column "time": line 2 has the same time, 2026-01-01 10:00 UTC.',
  ],
  [
    'a time twice, with a row between',
    csv(HEADER, FIRST, SECOND, FIRST),
    'Line 4, column "time": line 2 has the same time, 2026-01-01 10:00 UTC.',
  ],
  [
    'the newest row first',
    csv(HEADER, SECOND, FIRST),
    'Line 3, column "time": 2026-01-01 10:00 UTC is before line 2, 2026-01-01 10:01 UTC. The oldest row has to come first.',
  ],
  ['high below low', csv(HEADER, FIRST.replace('103', '98')), 'Line 2, column "high": 98 is below the low, 99.'],
  [
    'open outside',
    csv(HEADER, FIRST.replace(',100,', ',98.5,')),
    'Line 2, column "open": 98.5 is not between the low, 99, and the high, 103.',
  ],
  [
    'close outside',
    csv(HEADER, FIRST.replace('102', '110')),
    'Line 2, column "close": 110 is not between the low, 99, and the high, 103.',
  ],
  ['a volume below 0', csv(HEADER, FIRST.replace(/12$/, '-12')), 'Line 2, column "volume": -12 is below 0.'],
  ['too much', 'x'.repeat(LARGEST + 1), 'This is too much text. The limit is 2 MB.'],
])('refuses %s', (_, text, message, unit = 'milliseconds') => {
  expect(() => parseCsv(text, unit)).toThrow(new Error(message));
});

test('a file is read as UTF-8, or refused', async () => {
  const text = csv(HEADER, FIRST);
  expect(await textOf(new Blob([`\uFEFF${text}`]))).toBe(text);
  const inUtf16 = new Uint8Array(Uint16Array.from(text, (letter) => letter.charCodeAt(0)).buffer);
  for (const parts of [
    [new Uint8Array([0xff, 0xfe]), inUtf16],
    [inUtf16],
    [new Uint8Array([0x50, 0x4b, 3, 4, 0, 0x9c])],
  ]) {
    await expect(textOf(new Blob(parts))).rejects.toThrow('This is not a text file in UTF-8.');
  }
  await expect(textOf(new Blob(['x'.repeat(2_100_000)]))).rejects.toThrow('The file has 2.1 MB. The limit is 2 MB.');
});

const barsAt = (count: number, step: number): Bar[] =>
  Array.from({ length: count }, (_, i) => ({ time: START + i * step, open: 1, high: 1, low: 1, close: 1 }));

test('pages: the newest bars first, and none that opened at `before`', async () => {
  const bars = barsAt(2500, 60_000);
  const feed = historyOf({ bars, decimals: 5 }, '1m');
  const symbol = await feed.resolveSymbol('', signal);
  expect(symbol).toMatchObject({ tickSize: 0.00001, intervals: ['1m'] });
  const page = (before?: number) => feed.getBars({ symbol, interval: '1m', before, limit: 1000 }, signal);
  const [newest, middle, oldest] = [await page(), await page(bars[1500]!.time), await page(bars[500]!.time)];
  expect([newest, middle, oldest].map(({ length }) => length)).toEqual([1000, 1000, 500]);
  expect([...oldest, ...middle, ...newest]).toEqual(bars);
  expect(checkBars(middle)).toBeNull();
  expect(await page(bars[0]!.time)).toEqual([]);
});

test.each([
  [1, 60_000, '1m'],
  [3, 60_000, '1m'],
  [3, 120_000, '1m'],
  [3, 300_000, '5m'],
  [3, 86_400_000, '1D'],
  [3, 7 * 86_400_000, '1W'],
  [3, 31 * 86_400_000, '1M'],
  [3, 250, '1s'],
])('%i rows, %i ms apart: %s', (count, step, interval) => expect(intervalOf(barsAt(count, step))).toBe(interval));
