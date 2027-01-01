// What a wrapper for a framework tells a chart that runs.
import { expect, test } from 'vitest';
import { applyChanges, settingsOf } from '../../../src/chart/settings.ts';
import type { ChartModule, ChartOptions, Datafeed } from '../../../src/index.ts';
import { changesBetween } from '../../../src/wrappers/changes.ts';

const datafeed = { resolveSymbol() {}, getBars() {}, subscribeBars() {} } as unknown as Datafeed;
const base: ChartOptions = { symbol: 'AAPL', interval: '1D', datafeed };
const [one, two] = ['one', 'two'].map((name): ChartModule => ({ name, attach() {} })) as [ChartModule, ChartModule];

test('the same values are no change, whoever made the object around them', () => {
  expect(changesBetween(base, { ...base })).toEqual({});
  expect(changesBetween({ ...base, timezone: undefined }, base)).toEqual({});
});

test('several changes are one patch, and an option that is missing has its default again', () => {
  const changes = changesBetween({ ...base, timezone: 'UTC' }, { ...base, symbol: 'MSFT', interval: '1h' });
  expect(changes).toEqual({ symbol: 'MSFT', interval: '1h', timezone: undefined });
  expect('timezone' in changes).toBe(true);
});

test('a list counts by its entries and their order', () => {
  const last = { ...base, modules: [one, two] };
  expect(changesBetween(last, { ...base, modules: [one, two] })).toEqual({});
  for (const modules of [[two, one], [one], [one, { ...two }]]) {
    expect(changesBetween(last, { ...base, modules })).toEqual({ modules });
  }
});

test('a config group counts by identity here, and the chart compares its content', () => {
  const next = { ...base, grid: { vertical: true } };
  const changes = changesBetween({ ...base, grid: { vertical: true } }, next);
  expect(changes.grid).toBe(next.grid);
  expect([...applyChanges(settingsOf(next), changes).changed]).toEqual([]);
});

test('what counts only at the start is in no patch, also when it goes', () => {
  const start = { ...base, saved: { layout: {} }, barWidth: 12 };
  expect(changesBetween(base, start)).toEqual({});
  expect(changesBetween(start, base)).toEqual({});
  expect(changesBetween(start, { ...start, saved: {}, barWidth: 20 })).toEqual({});
});
