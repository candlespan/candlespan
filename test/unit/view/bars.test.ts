import { expect, test } from 'vitest';
import { areSameBars, changedFrom, type LoadedBars } from '../../../src/view/bars.ts';
import { generateBars } from '../../helpers/bars.ts';

const bars = generateBars(10).map((bar) => Object.freeze(bar));
const loaded = (changes: Partial<LoadedBars> = {}): LoadedBars => ({
  symbol: 'ACME',
  interval: '1D',
  bars,
  complete: false,
  ...changes,
});
const [last] = bars.slice(-1);
const price = { ...last!, close: last!.close + 1 };

test('from which bar on they are others', () => {
  const from = (now: Partial<LoadedBars>) => changedFrom(loaded(now), loaded());
  expect(from({ bars: [...bars.slice(0, -1), price] })).toBe(9);
  expect(from({ bars: [...bars, { ...price, time: price.time + 1 }] })).toBe(10);
  // The same bar, which is closed now, and the next one.
  expect(from({ bars: [...bars.slice(0, -1), { ...last!, closed: true }, price] })).toBe(9);
  expect(from({ bars: bars.map((bar, i) => (i === 4 ? { ...bar, high: 1e6 } : { ...bar })) })).toBe(4);
  // Older ones.
  expect(from({ bars: [{ ...last!, time: 0 }, ...bars] })).toBe(0);
  expect(from({ symbol: 'OTHER' })).toBe(0);
  expect(from({ interval: '1h' })).toBe(0);
  expect(changedFrom(loaded(), null)).toBe(0);
});

test('the same bars are no change, also in new objects', () => {
  expect(areSameBars(loaded(), loaded({ bars: bars.map((bar) => ({ ...bar })) }))).toBe(true);
  for (const other of [
    { complete: true },
    { bars: bars.slice(1) },
    { bars: bars.slice(0, -1) },
    { interval: '1h' as const },
  ]) {
    expect(areSameBars(loaded(), loaded(other))).toBe(false);
  }
});
