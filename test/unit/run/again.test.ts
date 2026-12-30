import { expect, test } from 'vitest';
import { firstChange, lastChange } from '../../../src/run/again.ts';

const lists = (values: Record<string, number[]>) =>
  Object.fromEntries(Object.entries(values).map(([name, list]) => [name, Float64Array.from(list)]));

const before = [NaN, 50, -100, 0, 20];

test.each([
  ['the same', before, -1],
  ['moved by 0.02 % of the largest one', [NaN, 50.02, -100, 0, 20], 1],
  ['moved by 0.005 % of it', [NaN, 50.005, -100, 0, 20], -1],
  ['a 0 that moved by 0.008 % of it', [NaN, 50, -100, 0.008, 20], -1],
  ['the largest one itself', [NaN, 50, -100.02, 0, 20], 2],
  ['a number that became NaN', [NaN, 50, NaN, 0, 20], 2],
  ['NaN that became a number', [0, 50, -100, 0, 20], 0],
  ['the first of two changes', [NaN, 50, -100, 7, 21], 3],
])('%s', (_, now, bar) => {
  expect(firstChange(lists({ a: before }), lists({ a: now }), 5)).toBe(bar);
});

test('the value at bar `same` and after it may change, and allows nothing at the others', () => {
  const now = lists({ a: [NaN, 50, -100, 1e9, NaN] });
  expect(firstChange(lists({ a: before }), now, 3)).toBe(-1);
  expect(firstChange(lists({ a: before }), now, 4)).toBe(3);
  expect(firstChange(lists({ a: [NaN, 51, -100, 0] }), now, 3)).toBe(1);
  expect(firstChange(lists({ a: before }), lists({ a: [1, 1, 1, 1, 1] }), 0)).toBe(-1);
});

test('the largest value counts per plot, and the first bar over all of them', () => {
  const large = [10_000, 10_000, 10_000];
  expect(firstChange(lists({ large, small: [1, 1, 1] }), lists({ large, small: [1, 1, 1.01] }), 3)).toBe(2);
  expect(
    firstChange(lists({ large, small: [1, 1, 1] }), lists({ large: [10_000, 10_000, 0], small: [1, 2, 1] }), 3),
  ).toBe(1);
});

test('a script with other plots than before has changed', () => {
  expect(firstChange(lists({ a: [1, 2] }), lists({ b: [1, 2] }), 2)).toBe(0);
});

test.each([
  ['the same', { turn: ['a', null, 'b'] }, { turn: ['a', null, 'b'] }, -1],
  ['another text', { turn: ['a', null, 'b'] }, { turn: ['a', null, 'c'] }, 2],
  ['a text that came', { turn: ['a', null, 'b'] }, { turn: ['a', 'x', 'b'] }, 1],
  ['a text that went', { turn: ['a', null, 'b'] }, { turn: [null, null, 'b'] }, 0],
  ['colors in the new one only', {}, { colors: [null, 'up', null] }, 1],
  ['colors in the old one only', { colors: [null, null, 'up'] }, {}, 2],
  ['colors in one of the two, none at any bar', {}, { colors: [null, null, null] }, -1],
])('texts and colors: %s', (_, before, now, bar) => {
  const line = lists({ line: [1, 2, 3] });
  expect(firstChange({ ...line, ...before }, { ...line, ...now }, 3)).toBe(bar);
  expect(lastChange({ ...line, ...before }, { ...line, ...now }, 0)).toBe(bar);
});

test('the last change from a bar on, over all plots', () => {
  const full = lists({ a: before, b: [1, 1, 1, 1, 1] });
  const other = (a: number[], b = [1, 1, 1, 1, 1]) => lastChange(full, lists({ a, b }), 1);
  expect(other(before)).toBe(0);
  expect(other([5, 50.005, -100, 0, 20])).toBe(0);
  expect(other([5, 50.02, -100, 0, 20])).toBe(1);
  expect(other([5, 50, -100, NaN, 20])).toBe(3);
  expect(other([5, 50, -100, NaN, 20], [NaN, NaN, NaN, NaN, NaN])).toBe(4);
});
