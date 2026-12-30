// What bars that are not loaded do to an indicator: how wrong a shown value can be, and how many more it asks for.
import { expect, test } from 'vitest';
import { ema, macd, rsi, sma } from '../../../src/indicators.ts';
import { defineIndicator } from '../../../src/indicators/define.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';

/** Daily closes of a coin: up to 8% up or down, about 5% on average. */
function coin(seed: number): number[] {
  const pick = numbers(seed);
  let close = 100;
  return Array.from({ length: 3000 }, () => (close *= Math.exp(pick(-80, 80) / 1000 - 0.001)));
}

test.each([
  ['EMA', { id: 'ema', inputs: { length: 200 } }, 0],
  ['MACD', { id: 'macd', inputs: { fast: 50, slow: 200, signal: 9 } }, 1],
] as const)(
  '%s of a coin that moves 5% a day: older bars move no shown value by more than 0.03% of the price',
  (_, item, pane) => {
    const chart = new IndicatorChart(indicators({ available: [ema, macd], initial: [item] }));
    const moves = Array.from({ length: 30 }, (_, seed) => {
      const bars = barsOf(coin(seed + 1));
      const line = (count: number) =>
        chart.frame({ bars: bars.slice(-count), complete: count === bars.length })[pane]!.layers[0]!.lines[0]!.values;
      const final = line(bars.length);
      const moved = line(2000).map((value, i) => Math.abs(value - final[i + 1000]!) / bars[i + 1000]!.close);
      const shown = moved.filter((move) => !Number.isNaN(move));
      expect(shown.length).toBeGreaterThan(300);
      return Math.max(...shown);
    });
    expect(moves.filter((move) => move > 3e-4)).toEqual([]);
  },
);

test('without a value at the newest bar it asks for more bars than its warmup, until it has one', () => {
  const pick = numbers(5);
  let cents = 10_000;
  // One minute bars, without a trade in the last 160.
  const bars = barsOf(Array.from({ length: 2000 }, (_, i) => (i < 1840 ? (cents += pick(-3, 3)) : cents) / 100));
  const chart = new IndicatorChart(indicators({ available: [rsi], initial: [{ id: 'rsi' }] }));
  const shown = (count: number) => {
    const { texts, history } = chart.frame({ bars: bars.slice(-count), complete: false })[1]!.layers[0]!;
    return [texts, history];
  };
  const warmup = 12 * 14;
  expect(shown(100)).toEqual([['–'], warmup]);
  // All that are loaded: the chart asks for one more page.
  expect(shown(300)).toEqual([['–'], 300]);
  expect(shown(600)).toEqual([[expect.stringMatching(/^\d+\.\d$/)], warmup]);
});

test('one that never has a value at the newest bar asks for ten times its warmup and no more', () => {
  const late = defineIndicator({
    ...sma,
    id: 'late',
    calculate: (bars) => ({ value: bars.map((_, i) => (bars[i + 1] ? 1 : NaN)) }),
  });
  const chart = new IndicatorChart(
    indicators({ available: [late], initial: [{ id: 'late', inputs: { length: 21 } }] }),
  );
  const history = (count: number) =>
    chart.frame({ bars: barsOf(Array(count).fill(5)), complete: false })[0]!.layers[0]!.history;
  expect([10, 21, 199, 200, 5000].map(history)).toEqual([20, 21, 199, 200, 200]);
});
