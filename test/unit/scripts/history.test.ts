import { expect, test } from 'vitest';
import { firstOf, inPlace, Measured } from '../../../src/scripts/history.ts';

test('the first bar moves on in steps, and a script never gets more than allowed or less than 98 % of it', () => {
  expect([50_000, 50_001, 51_000, 51_001].map((count) => firstOf(count, 50_000))).toEqual([0, 1000, 1000, 2000]);
  for (const most of [5000, 5049, 50_000]) {
    for (let count = most + 1; count < 60_000; count += 7) {
      const given = count - firstOf(count, most);
      if (given > most || given < 0.98 * most) {
        throw new Error(`${given} of ${count} bars with ${most}`);
      }
    }
  }
});

test('lists of another length, or something else, stay as they are: the chart refuses them', () => {
  expect(inPlace({ a: Float64Array.of(1, 2) }, 1, 3)).toEqual({ a: Float64Array.of(NaN, 1, 2) });
  for (const wrong of [{ a: Float64Array.of(1) }, { a: Float64Array.of(1, 2), b: null }, { a: { length: 1e9 } }]) {
    expect(inPlace(wrong, 1, 3)).toEqual({ ...wrong, a: wrong.a.length === 2 ? Float64Array.of(NaN, 1, 2) : wrong.a });
  }
});

test('texts, and colors beside the values, move with them', () => {
  const up = [null, 'up'];
  expect(inPlace({ turn: ['a', null], line: { values: Float64Array.of(1, 2), colors: up } }, 1, 3)).toEqual({
    turn: [null, 'a', null],
    line: { values: Float64Array.of(NaN, 1, 2), colors: [null, null, 'up'] },
  });
  expect(inPlace({ line: { values: Float64Array.of(1, 2), colors: ['up'] } }, 1, 3)).toEqual({
    line: { values: Float64Array.of(NaN, 1, 2), colors: ['up'] },
  });
});

test('it remembers the last eight, each for as long as there are less than twice as many bars', () => {
  const measured = new Measured();
  for (let i = 0; i < 9; i++) {
    measured.set(`${i}`, 5000, i);
  }
  expect(measured.get('0', 5000)).toBeUndefined();
  expect(measured.get('1', 9999)).toBe(1);
  expect(measured.get('1', 10_000)).toBeUndefined();
  // To use it does not make it younger.
  measured.set('1', 9000, 1);
  expect(measured.get('1', 10_000)).toBeUndefined();
  measured.set('1', 10_000, 1);
  expect(measured.get('1', 19_000)).toBe(1);
});
