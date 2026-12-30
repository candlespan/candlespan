import { expect, test } from 'vitest';
import {
  cellsOf,
  clamped,
  firstDayOfWeek,
  isOutside,
  moved,
  pageOf,
  type Layout,
} from '../../../src/controls/date-picker/pages.ts';

const day = (text: string) => Temporal.PlainDate.from(text);
const ends = (cells: Temporal.PlainDate[]) => [String(cells[0]), String(cells.at(-1)), cells.length];
const [MONDAY, SUNDAY] = [1, 7].map((firstDay) => ({ firstDay, lastYear: 2026 })) as [Layout, Layout];

test('a month begins with the first day of the week, and has six weeks', () => {
  expect(ends(cellsOf(day('2026-12-26'), 'days', MONDAY))).toEqual(['2026-11-30', '2027-01-10', 42]);
  expect(ends(cellsOf(day('2026-12-26'), 'days', SUNDAY))).toEqual(['2026-11-29', '2027-01-09', 42]);
  // One that begins with it has no days in front.
  expect(ends(cellsOf(day('2026-06-30'), 'days', MONDAY))).toEqual(['2026-06-01', '2026-07-12', 42]);
  // Every day once, also in the week in which clocks change.
  expect(new Set(cellsOf(day('2026-03-29'), 'days', MONDAY).map(String)).size).toBe(42);
});

test('the pages of months and years', () => {
  expect(ends(cellsOf(day('2024-02-29'), 'months', MONDAY))).toEqual(['2024-01-01', '2024-12-01', 12]);
  expect(ends(cellsOf(day('2024-02-29'), 'years', MONDAY))).toEqual(['2007-01-01', '2026-01-01', 20]);
  // The last year that can be picked ends its page.
  const years = (year: number) => ends(cellsOf(day(`${year}-06-15`), 'years', MONDAY)).slice(0, 2);
  expect([years(2026), years(2007), years(2006), years(2027)]).toEqual([
    years(2007),
    ['2007-01-01', '2026-01-01'],
    ['1987-01-01', '2006-01-01'],
    ['2027-01-01', '2046-01-01'],
  ]);
  expect(
    (['days', 'months', 'years'] as const).map((level) => String(pageOf(day('2026-12-31'), level, MONDAY))),
  ).toEqual(['2026-12-01', '2026-01-01', '2007-01-01']);
});

test('where the keys lead', () => {
  const to = (
    key: string,
    { from = '2026-12-26', level = 'days' as 'days' | 'months' | 'years', shift = false, first = MONDAY } = {},
  ) => String(moved(day(from), level, key, shift, first));
  expect(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((key) => to(key))).toEqual([
    '2026-12-25',
    '2026-12-27',
    '2026-12-19',
    '2027-01-02',
  ]);
  expect(['Home', 'End'].map((key) => to(key))).toEqual(['2026-12-21', '2026-12-27']);
  expect(['Home', 'End'].map((key) => to(key, { first: SUNDAY }))).toEqual(['2026-12-20', '2026-12-26']);
  // A month without that day has its last one.
  expect([to('PageUp', { from: '2026-03-31' }), to('PageDown', { from: '2026-01-31' })]).toEqual([
    '2026-02-28',
    '2026-02-28',
  ]);
  expect([to('PageUp', { shift: true, from: '2024-02-29' }), to('PageDown', { shift: true })]).toEqual([
    '2023-02-28',
    '2027-12-26',
  ]);
  expect(['ArrowUp', 'Home', 'End', 'PageUp'].map((key) => to(key, { level: 'months', from: '2026-05-10' }))).toEqual([
    '2026-02-10',
    '2026-04-10',
    '2026-06-10',
    '2025-05-10',
  ]);
  expect(
    ['ArrowDown', 'Home', 'End', 'PageDown'].map((key) => to(key, { level: 'years', from: '2026-05-10' })),
  ).toEqual(['2030-05-10', '2023-05-10', '2026-05-10', '2046-05-10']);
  expect(['a', 'Tab', 'Enter', 'Escape'].map((key) => to(key))).toEqual(Array(4).fill('null'));
});

test('what lies outside', () => {
  const bounds = { min: day('1900-01-15'), max: day('2026-12-26') };
  expect(['1800-01-01', '2026-12-26', '2026-12-27'].map((text) => String(clamped(day(text), bounds)))).toEqual([
    '1900-01-15',
    '2026-12-26',
    '2026-12-26',
  ]);
  const isOut = (start: string, size: Temporal.DurationLike) => isOutside(day(start), size, bounds);
  expect([
    isOut('1900-01-14', { days: 1 }),
    isOut('1900-01-15', { days: 1 }),
    isOut('2026-12-26', { days: 1 }),
    isOut('2026-12-27', { days: 1 }),
  ]).toEqual([true, false, false, true]);
  // A month that is only partly inside can be opened.
  expect([
    isOut('1899-12-01', { months: 1 }),
    isOut('1900-01-01', { months: 1 }),
    isOut('2026-12-01', { months: 1 }),
    isOut('2027-01-01', { months: 1 }),
  ]).toEqual([true, false, false, true]);
});

test('the first day of the week', () => {
  expect(['pl', 'en-US', 'en-GB', 'ar-EG', 'de'].map(firstDayOfWeek)).toEqual([1, 7, 1, 6, 1]);
});
