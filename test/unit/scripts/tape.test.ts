import { describe, expect, test } from 'vitest';
import { columnsOf, Tape } from '../../../src/scripts/tape.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const bars = Array.from({ length: 10 }, (_, i) => ({ ...bar(i * 60_000, 100 + i), volume: 5 }));
const next = bar(600_000, 111);
const withBar = (at: number, changes: Partial<Bar>) =>
  bars.map((each, i) => (i === at ? { ...each, ...changes } : each));

describe('from', () => {
  test.each<[name: string, bars: readonly Bar[], from: number]>([
    ['the same bars: from is their number', bars, 10],
    ['copies of the same bars', bars.map((each) => ({ ...each })), 10],
    ['the newest price moved: from is the last bar', withBar(9, { close: 200, high: 200 }), 9],
    ['a new bar has begun: the one before is sent again', [...bars, next], 9],
    ['the same prices, and the last bar is closed: it is sent again', withBar(9, { closed: true }), 9],
    ['a corrected bar', withBar(7, { low: 1 }), 7],
    ['a volume alone', withBar(3, { volume: 6 }), 3],
    ['older bars in front', [bar(-60_000), ...bars], 0],
    ['fewer bars: the last one of them is open now', bars.slice(0, 5), 4],
    ['fewer bars, the last one is closed', bars.slice(0, 5).map((each) => ({ ...each, closed: true })), 5],
  ])('%s', (_, now, from) => {
    const tape = new Tape();
    expect(tape.next('A', bars, 0)).toEqual({ from: 0, gone: [] });
    expect(tape.next('A', now, 0).from).toBe(from);
    expect(tape.next('A', now, 0).from).toBe(now.length);
  });
});

describe('gone', () => {
  test('the ninth series: the one that was used first is gone, and coming back it is sent whole', () => {
    const tape = new Tape();
    for (const series of 'ABCDEFGH') {
      tape.next(series, bars, 0);
    }
    tape.next('A', bars, 1);
    expect(tape.next('I', bars, 2)).toEqual({ from: 0, gone: ['B'] });
    expect(tape.next('A', bars, 3)).toEqual({ from: 10, gone: [] });
    expect(tape.next('B', bars, 4)).toEqual({ from: 0, gone: ['C'] });
  });

  test('one without a run for 60 s is gone with the next order, but not the one that the order is for', () => {
    const tape = new Tape();
    tape.next('A', bars, 0);
    tape.next('B', bars, 1);
    expect(tape.next('B', bars, 60_000).gone).toEqual([]);
    expect(tape.next('B', bars, 200_000)).toEqual({ from: 10, gone: ['A'] });
  });
});

test('columns: six, time to volume, NaN for a missing volume', () => {
  const open: Bar = { time: 5, open: 1, high: 4, low: 0.5, close: 2 };
  expect(columnsOf([...bars, open], 9).map((column) => [...column])).toEqual([
    [bars[9]!.time, 5],
    [bars[9]!.open, 1],
    [bars[9]!.high, 4],
    [bars[9]!.low, 0.5],
    [bars[9]!.close, 2],
    [5, NaN],
  ]);
  expect(columnsOf(bars, 10).map(({ length }) => length)).toEqual([0, 0, 0, 0, 0, 0]);
});
