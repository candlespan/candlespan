import { expect, test } from 'vitest';
import { scaleNote } from '../../../src/chart/scale-rows.ts';
import { pl } from '../../../src/i18n/pl.ts';
import { index100 } from '../../../src/scale/index-100.ts';
import { percent as rules } from '../../../src/scale/percent.ts';
import { barText } from '../../../src/scale/relative-rules.ts';
import { PRICES, type ScaleAbout, type ScaleInUse } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { Interval, Language } from '../../../src/types.ts';

const en: Language = { locale: 'en-US' };
/** Percent is wanted, whatever the axis writes. */
const WANTED: ScaleInUse = { ...PRICES, rules };
const at = (time: string, close = 93.39) => ({ time: Date.parse(time), close });
const percent = (time: string): ScaleInUse => ({ ...WANTED, labels: 'percent', base: at(time) });
const lost = (time: string, close = -36.98): ScaleInUse => ({ ...WANTED, base: at(time, close) });
const about = (
  language = en,
  interval: Interval = '1D',
  timezone = 'America/New_York',
  since?: string,
): ScaleAbout => ({
  interval,
  timezone,
  language,
  chosen: { since },
  config: { timeAxis: {} },
});
const note = (scale: ScaleInUse, ...rest: Parameters<typeof about>) => scaleNote(scale, about(...rest));
/** With plain spaces. Those in a date keep it in one line. */
const label = (...args: Parameters<typeof note>) => note(...args)?.label.replaceAll('\u00a0', ' ');
const key = (...args: Parameters<typeof note>) => note(...args)?.key;

test('the texts', () => {
  const texts = (language: Language) =>
    [{ ...PRICES, logarithm }, { ...PRICES, linearFor: 'WTI' }, percent('2026-03-12'), lost('2020-04-20')].map(
      (scale) => label(scale, language),
    );
  expect(texts(en)).toEqual([
    'Log',
    'Linear: WTI has a price near or below 0',
    '% since the close of Mar 12, 2026',
    'No percentage: at or below 0 at the close of Apr 20, 2020',
  ]);
  expect(texts(pl)).toEqual([
    'Log',
    'Liniowa: WTI ma cenę bliską 0 lub niższą',
    '% od zamknięcia: 12 mar 2026',
    'Bez procentów: 0 lub mniej na zamknięciu (20 kwi 2020)',
  ]);
});

test('an index', () => {
  const index: ScaleInUse = { ...percent('2026-03-12'), rules: index100, labels: 'index' };
  expect([label(index), label({ ...index, logarithm })]).toEqual([
    'Index: the close of Mar 12, 2026 = 100',
    'Log · Index: the close of Mar 12, 2026 = 100',
  ]);
  expect(label({ ...index, base: at('2026-03-09') }, pl, '1W')).toBe(
    'Indeks: zamknięcie (tydzień od 9 mar 2026) = 100',
  );
  const none = { ...lost('2020-04-20'), rules: index100 };
  expect([label(none), label(none, pl)]).toEqual([
    'No index: at or below 0 at the close of Apr 20, 2020',
    'Bez indeksu: 0 lub mniej na zamknięciu (20 kwi 2020)',
  ]);
});

test('a symbol without a name is a reason too', () => {
  expect(label({ ...PRICES, linearFor: '' })).toBe('Linear:  has a price near or below 0');
});

test('the line for each interval', () => {
  expect(label(percent('2026-03-09'), en, '1W')).toBe('% since the close of the week of Mar 9, 2026');
  expect(label(percent('2026-02-02'), en, '1M')).toBe('% since the close of Feb 2026');
  expect(label(percent('2026-03-11T19:55Z'), en, '5m')).toBe('% since the close of Mar 11, 2026, 15:55');
  expect(label(percent('2026-03-11T19:55Z'), en, '5m', 'Asia/Tokyo')).toBe('% since the close of Mar 12, 2026, 04:55');
  expect(label(percent('2026-03-09'), pl, '1W')).toBe('% od zamknięcia: tydzień od 9 mar 2026');
  expect(label(percent('2026-02-02'), pl, '1M')).toBe('% od zamknięcia: lut 2026');
  expect(barText(Date.parse('2026-03-09'), about(en, '1W'))).toBe('the week of Mar\u00a09,\u00a02026');
});

test('both, and a reason', () => {
  expect(label({ ...percent('2026-03-12'), logarithm })).toBe('Log · % since the close of Mar 12, 2026');
  expect(label({ ...lost('2020-04-20'), linearFor: 'WTI' })).toBe(
    'Linear: WTI has a price near or below 0 · No percentage: at or below 0 at the close of Apr 20, 2020',
  );
});

test('the key stays while the base moves, and changes when it is lost, when the logarithm goes, and for another symbol', () => {
  const base = percent('2026-03-12');
  expect(key({ ...base, base: at('2026-03-13', 99) })).toBe(key(base));
  expect(key(lost('2020-04-21', 0))).toBe(key(lost('2020-04-20')));
  const others = [
    base,
    lost('2026-03-12'),
    { ...base, logarithm },
    { ...PRICES, logarithm },
    { ...base, linearFor: 'WTI' },
    { ...base, linearFor: 'OIL' },
  ];
  expect(new Set(others.map((scale) => key(scale))).size).toBe(6);
});

test('prices on a linear axis say nothing, also while no percentage can be counted yet', () => {
  expect(note(PRICES)).toBeNull();
  expect(note({ ...WANTED, labels: 'percent' })).toBeNull();
});

test('a line never ends within a date', () => {
  expect(note(lost('2020-04-20'))!.label).toBe('No percentage: at or below 0 at the close of Apr\u00a020,\u00a02020');
  expect(note({ ...WANTED, day: 'loading' }, en, '1D', 'UTC', '2026-03-13')!.label).toBe(
    'Loading back to Mar\u00a013,\u00a02026',
  );
});

test('the date of a bar as the page writes it at the crosshair', () => {
  const asked: unknown[] = [];
  const format = (...args: unknown[]) => (asked.push(args), '12.03.2026 r.');
  const own = { ...about(), config: { timeAxis: { format } } };
  expect(scaleNote(percent('2026-03-12'), own)!.label).toBe('% since the close of 12.03.2026\u00a0r.');
  expect(asked).toEqual([[Date.parse('2026-03-12'), 'crosshair']]);
  expect(barText(0, { ...own, interval: '1W' })).toBe('the week of 12.03.2026\u00a0r.');
  // Without a time axis there is no format either.
  expect(barText(0, { ...about(), config: { timeAxis: false } })).toBe('Jan\u00a01,\u00a01970');
});

test('the day', () => {
  const loading: ScaleInUse = { ...WANTED, day: 'loading' };
  const missed: ScaleInUse = { ...percent('2026-10-07T19:14Z'), day: 'missed' };
  const day = (scale: ScaleInUse, language = en) => label(scale, language, '1m', 'America/New_York', '2026-03-13');
  expect(day(loading)).toBe('Loading back to Mar 13, 2026');
  expect(day(missed)).toBe('Mar 13, 2026 is too far back for 1m · % since the close of Oct 7, 2026, 15:14');
  expect(day({ ...loading, logarithm })).toBe('Log · Loading back to Mar 13, 2026');
  expect(day(loading, pl)).toBe('Ładowanie do 13 mar 2026');
  expect(day(missed, pl)).toBe('13 mar 2026 to za daleko dla 1m · % od zamknięcia: 7 paź 2026, 15:14');
  // Once it is there, only the bar that it begins with.
  expect(day(percent('2026-03-12T20:59Z'))).toBe('% since the close of Mar 12, 2026, 16:59');
  // Taken back while a drag holds the scale.
  expect(note(loading)).toBeNull();
});

test('another day is another key, and so is one that cannot be reached. Its base is none', () => {
  const day = (scale: ScaleInUse, since?: string) => key(scale, en, '1D', 'UTC', since);
  const [reached, missed] = [percent('2026-03-12'), { ...percent('2026-03-12'), day: 'missed' as const }];
  const loading = { ...WANTED, day: 'loading' as const };
  const all = [
    day(reached),
    ...[reached, missed, loading].flatMap((scale) => [day(scale, '2026-03-13'), day(scale, '2026-03-16')]),
  ];
  expect(new Set(all).size).toBe(7);
  expect(day({ ...missed, base: at('2026-05-05', 5) }, '2026-03-13')).toBe(day(missed, '2026-03-13'));
  // With prices the day does nothing.
  expect(day({ ...PRICES, logarithm }, '2026-03-13')).toBe(day({ ...PRICES, logarithm }));
});
