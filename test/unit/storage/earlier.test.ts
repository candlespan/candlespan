import { expect, test } from 'vitest';
import { textToDrop } from '../../../src/storage/earlier.ts';

const DAY = 86_400_000;
const texts = (count: number, dayOf: (i: number) => number, sourceOf: (i: number) => string = String) =>
  Array.from({ length: count }, (_, i) => ({
    version: i + 1,
    at: Date.UTC(2026, 0, 5, 12) + dayOf(i) * DAY + i,
    source: sourceOf(i),
  }));

test('21 texts all stay', () => {
  expect(textToDrop(texts(21, () => 0))).toBeUndefined();
});

test('first goes one that is there again later: to restore a text pushes out no other one', () => {
  expect(
    textToDrop(
      texts(
        22,
        () => 0,
        (i) => (i === 21 ? '5' : String(i)),
      ),
    )?.version,
  ).toBe(6);
});

test('then an older one of a day that has a later one, so the last text of each day stays', () => {
  // Three days with one text each, and then many tries of today.
  expect(textToDrop(texts(22, (i) => Math.min(i, 3)))?.version).toBe(4);
  // Of yesterday there are two.
  expect(textToDrop(texts(22, (i) => (i < 2 ? 0 : i)))?.version).toBe(1);
});

test('then the oldest, and never one of the newest 11 before it', () => {
  expect(textToDrop(texts(22, (i) => (i < 11 ? i : 11)))?.version).toBe(1);
});
