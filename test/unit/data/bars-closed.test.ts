import { expect, test } from 'vitest';
import {
  applyLiveBar,
  checkBar,
  copyBar,
  inPlaceOf,
  mergeBars,
  placeBar,
  sameBar,
  sameBarAndVolume,
} from '../../../src/data/bars.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const closed = (time: number, close?: number): Bar => ({ ...bar(time, close), closed: true });

test('a closed that is no boolean is refused', () => {
  const reason = (value: unknown) => checkBar({ ...bar(1), closed: value as boolean });
  expect(['yes', 1, null].map(reason)).toEqual([
    'closed must be true or false, got string yes',
    'closed must be true or false, got number 1',
    'closed must be true or false, got object null',
  ]);
  expect([true, false, undefined].map(reason)).toEqual([null, null, null]);
});

test('copyBar keeps true, and nothing else', () => {
  expect(copyBar(closed(1))).toStrictEqual(closed(1));
  expect(Object.keys(copyBar({ ...bar(1), closed: false }))).not.toContain('closed');
  expect(Object.keys(copyBar(bar(1)))).not.toContain('closed');
});

/** Each way in which a bar takes the place of the last of three. */
const ways: [string, (bars: Bar[], bar: Bar) => Bar[]][] = [
  ['applyLiveBar', (bars, bar) => (applyLiveBar(bars, bar), bars)],
  ['placeBar', (bars, bar) => (placeBar(bars, bar), bars)],
  ['mergeBars', (bars, bar) => mergeBars(bars, [bar])],
];

test.each(ways)('the same prices without the field: it stays closed, %s', (_, put) => {
  const [before, again] = [closed(3), bar(3)];
  expect(put([bar(1), bar(2), before], again)).toStrictEqual([bar(1), bar(2), closed(3)]);
  expect(put([bar(1), bar(2), before], { ...again, closed: false })[2]!.closed).toBe(true);
  expect(again).toStrictEqual(bar(3));
  // Nor does it get to a bar beside it.
  expect(put([bar(1), bar(2), before], bar(4))).toStrictEqual([bar(1), bar(2), before, bar(4)]);
});

test.each(ways)('another close, high or volume: it is open again, %s', (_, put) => {
  for (const change of [{ close: 9 }, { high: 11 }, { volume: 6 }]) {
    const next = { ...bar(3), volume: 5, ...change };
    expect(put([bar(2), { ...closed(3), volume: 5 }], next)).toStrictEqual([bar(2), next]);
  }
});

test('a volume that history lacks is another volume', () => {
  expect(inPlaceOf({ ...closed(1), volume: 5 }, bar(1))).toStrictEqual(bar(1));
});

test('inPlaceOf gives the bar itself when there is nothing to keep', () => {
  const next = bar(1);
  for (const before of [undefined, bar(1), closed(1, 9), closed(2)]) {
    expect(inPlaceOf(before, next)).toBe(next);
  }
  const both = closed(1);
  expect(inPlaceOf(closed(1), both)).toBe(both);
});

test('sameBar does not see it, sameBarAndVolume does', () => {
  expect(sameBar(bar(1), closed(1))).toBe(true);
  expect(sameBarAndVolume(bar(1), closed(1))).toBe(false);
  expect(sameBarAndVolume(closed(1), closed(1))).toBe(true);
  expect(sameBarAndVolume(bar(1), { ...bar(1), closed: false })).toBe(true);
});
