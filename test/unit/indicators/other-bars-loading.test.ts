// What an indicator keeps of the symbols that it asks for, without a chart: how many bars it needs, and what it lets go.
import { describe, expect, test, vi } from 'vitest';
import { OtherBars } from '../../../src/indicators/other-bars.ts';
import type { Data } from '../../../src/indicators/values-now.ts';
import { otherSymbols } from '../../../src/other-symbols.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { about } from '../../helpers/indicator-chart.ts';

const minutes = (...places: number[]): Bar[] => places.map((place) => bar(place * 60_000));
const data = (...places: number[]) => ({ ...about(), interval: '1m', bars: minutes(...places), waited: 0 }) as Data;
const settled = () => new Promise((resolve) => setTimeout(resolve));

/** `bars`: those of each other symbol, undefined while it loads. */
function setup(bars: Record<string, Bar[] | undefined>) {
  const log: string[] = [];
  const datafeed = {} as never;
  const loadSymbol = vi.fn((_: unknown, symbol: string) => {
    log.push(`load ${symbol}`);
    return {
      status: bars[symbol] ? 'ready' : 'loading',
      bars: bars[symbol] ?? [],
      remove: () => void log.push(`remove ${symbol}`),
    };
  });
  const others = new OtherBars({ loadSymbol, datafeed: () => datafeed } as never, () => 'AAPL');
  const calculate = async (own: Data, ...symbols: string[]) => {
    others.begin();
    for (const symbol of symbols) {
      others.at(otherSymbols, symbol, own);
    }
    others.settle(false);
    await settled();
  };
  return { others, log, loadSymbol, calculate };
}

describe('how many bars before the first visible one it takes', () => {
  const cases: [title: string, other: number[], from: number, count: number, back: number][] = [
    ['all are there', [0, 1, 2, 3, 4, 5], 4, 3, 2],
    ['one is enough', [0, 1, 2, 3, 4, 5], 4, 1, 0],
    ['two are missing between them', [0, 1, 4, 5], 4, 3, 4],
    ['its first bar is the third one: the rest counts as if it were there', [2, 3, 4, 5], 4, 5, 4],
    ['it begins behind the visible one', [5], 3, 2, 1],
    ['none at the same time', [9], 3, 2, 1],
    ['never more than ten', [0], 5, 40, 10],
  ];
  test.each(cases)('%s', async (_, other, from, count, back) => {
    const { others, calculate } = setup({ X: minutes(...other) });
    const own = data(0, 1, 2, 3, 4, 5);
    await calculate(own, 'X');
    await calculate(own, 'X');
    expect(others.back(from, count, 10)).toBe(back);
  });
});

test('the row explains why nothing is there: while one loads, and for one that never has a bar at the same time', async () => {
  const own = data(0, 1, 2);
  const explains = async (bars: Bar[] | undefined, symbol = 'X') => {
    const { others, calculate } = setup({ X: bars });
    await calculate(own, symbol);
    await calculate(own, symbol);
    return others.explains;
  };
  expect([
    await explains(undefined),
    await explains(minutes(7)),
    await explains(minutes(0, 1)),
    await explains(minutes(1)),
    await explains(undefined, 'AAPL'),
  ]).toEqual([true, true, false, false, false]);
});

test('it loads each symbol once, and lets go what nobody asks for any more', async () => {
  const { log, calculate, others } = setup({ X: minutes(0), Y: minutes(0) });
  const own = data(0);
  // Two frames before the first one is loaded.
  const both = [calculate(own, 'X', 'Y'), calculate(own, 'X', 'Y')];
  await Promise.all(both);
  expect(log).toEqual(['load X', 'load Y']);
  await calculate(own, 'Y');
  expect(log).toEqual(['load X', 'load Y', 'remove X']);
  others.destroy();
  expect(log.at(-1)).toBe('remove Y');
});

test('one that is taken off the chart loads nothing any more, also in the middle of it', async () => {
  const { log, calculate, others, loadSymbol } = setup({});
  const done = calculate(data(0), 'X');
  others.destroy();
  await done;
  expect(log).toEqual([]);

  const second = setup({});
  const load = second.loadSymbol.getMockImplementation()!;
  second.loadSymbol.mockImplementation((rules, symbol) => {
    const loaded = load(rules, symbol);
    second.others.destroy();
    return loaded;
  });
  await second.calculate(data(0), 'X', 'Y');
  expect(second.log).toEqual(['load X', 'remove X']);
  expect(loadSymbol).not.toHaveBeenCalled();
});

test('a symbol has to be a text', () => {
  const { others } = setup({});
  for (const symbol of [5, null, '']) {
    expect(() => others.at(otherSymbols, symbol as never, data(0))).toThrow('barsOf needs a symbol');
  }
});
