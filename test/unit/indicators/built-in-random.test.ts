import { describe, expect, test } from 'vitest';
import { ema, macd, rsi, sma, type PlotValues } from '../../../src/indicators.ts';
import { generateBars } from '../../helpers/bars.ts';
import { about } from '../../helpers/indicator-chart.ts';
import { numbers } from '../../helpers/numbers.ts';
import { slowEma, slowMacd, slowRsi, slowSma } from '../../helpers/slow-indicators.ts';

const style = { color: '#000000', width: 1 };

/** The largest distance between two series. A value that only one of them has is infinitely far away. */
function distance(plot: PlotValues, expected: readonly number[]): number {
  const found = plot as ArrayLike<number | null>; // none of these has colors
  if (found.length !== expected.length) {
    return Infinity;
  }
  let most = 0;
  expected.forEach((value, i) => {
    if (Number.isNaN(value) !== Number.isNaN(found[i])) {
      most = Infinity;
    } else if (!Number.isNaN(value)) {
      most = Math.max(most, Math.abs(value - found[i]!));
    }
  });
  return most;
}

describe('random series of 1 to 600 bars, random lengths', () => {
  const pick = numbers(20261224);
  const cases = Array.from({ length: 300 }, (_, seed) => {
    const bars = generateBars(pick(1, 600), { seed });
    // Some stand still for a while, as an illiquid symbol does.
    const [from, until] = [pick(0, 600), pick(0, 600)];
    const close = bars[from]?.close;
    if (close !== undefined) {
      for (let i = from; i < Math.min(until, bars.length); i++) {
        bars[i] = { ...bars[i]!, close };
      }
    }
    return { bars, closes: bars.map((bar) => bar.close), length: pick(1, seed % 3 ? 50 : 500) };
  });

  test('SMA', () => {
    for (const { bars, closes, length } of cases) {
      expect(distance(sma.calculate(bars, { length, ...style }, about()).value!, slowSma(closes, length))).toBeLessThan(
        1e-9,
      );
    }
  });

  test('EMA', () => {
    for (const { bars, closes, length } of cases) {
      expect(distance(ema.calculate(bars, { length, ...style }, about()).value!, slowEma(closes, length))).toBeLessThan(
        1e-9,
      );
    }
  });

  test('RSI', () => {
    for (const { bars, closes, length } of cases) {
      expect(distance(rsi.calculate(bars, { length, ...style }, about()).value!, slowRsi(closes, length))).toBeLessThan(
        1e-9,
      );
    }
  });

  test('MACD', () => {
    for (const { bars, closes, length: slow } of cases) {
      const [fast, signal] = [pick(1, Math.max(1, slow - 1)), pick(1, 40)];
      const inputs = { fast, slow, signal, macdColor: '#000000', macdWidth: 1, signalColor: '#000000', signalWidth: 1 };
      const found = macd.calculate(bars, inputs, about());
      const expected = slowMacd(closes, fast, slow, signal);
      for (const plot of ['macd', 'signal', 'histogram'] as const) {
        expect(distance(found[plot]!, expected[plot])).toBeLessThan(1e-9);
      }
    }
  });
});
