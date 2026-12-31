import { expect, test } from 'vitest';
import { drawCandle, type Prices } from '../../../src/chart-types/candle.ts';
import { averagesOf, heikinAshi, WARMUP } from '../../../src/chart-types/heikin-ashi.ts';
import type { Layer } from '../../../src/module-types.ts';
import type { Bar } from '../../../src/types.ts';
import { generateBars } from '../../helpers/bars.ts';
import { askedOf, DOWN, drawType, UP } from '../../helpers/drawn-type.ts';

const layerOf = () => heikinAshi.layer!({ color: undefined, lineWidth: 2, level: null });
const candle = (open: number, high: number, low: number, close: number): Bar => ({ time: 0, open, high, low, close });
const view = { barWidth: 8, dpr: 2, height: 400 };
const loading = { key: 'loading', label: 'Loading older prices', values: [], always: true };

const three = [candle(10, 12, 9, 11), candle(11, 15, 11, 14), candle(14, 14, 8, 9)];

test('three bars by hand', () => {
  expect(averagesOf(three, 0, 2)).toEqual([
    { open: 10.5, high: 12, low: 9, close: 10.5 },
    { open: 10.5, high: 15, low: 10.5, close: 12.75 },
    { open: 11.625, high: 14, low: 8, close: 11.25 },
  ]);
  expect(askedOf(layerOf(), three)).toEqual([
    [49.5, 88, 1, 3, UP],
    [46.5, 89.5, 7, 0, UP],
    [59.5, 85, 1, 4.5, UP],
    [56.5, 87.25, 7, 2.25, UP],
    [69.5, 86, 1, 6, DOWN],
    [66.5, 88.375, 7, 0.375, DOWN],
  ]);
});

test('range has a low that no bar has traded', () => {
  const layer = layerOf();
  askedOf(layer, three);
  expect(layer.range!(1, 1)).toEqual({ min: 10.5, max: 15 });
  expect(layer.range!(0, 2)).toEqual({ min: 8, max: 15 });
});

test('it says that its candles stand at other values than the prices', () => {
  expect(heikinAshi.derived).toBe(true);
});

test('64 bars before the view give the same pixels as the first bar', () => {
  const bars = generateBars(500);
  // Every average from the one before it, back to the first bar there is.
  const averages: Prices[] = [];
  for (const { open, high, low, close } of bars) {
    const before = averages.at(-1);
    const mean = (open + high + low + close) / 4;
    const start = before ? (before.open + before.close) / 2 : (open + close) / 2;
    averages.push({ open: start, high: Math.max(high, start, mean), low: Math.min(low, start, mean), close: mean });
  }
  const fromTheFirst: Layer = {
    range: (from, to) => ({
      min: Math.min(...averages.slice(from, to + 1).map(({ low }) => low)),
      max: Math.max(...averages.slice(from, to + 1).map(({ high }) => high)),
    }),
    draw(painter, frame) {
      for (let i = frame.from; i <= frame.to; i++) {
        const each = averages[i]!;
        drawCandle(painter, frame, i, each, each.close >= each.open ? frame.theme.up : frame.theme.down);
      }
    },
  };
  expect(layerOf().history).toBe(WARMUP);
  // The pixels alone would not notice if it went back 4 bars only.
  expect(averagesOf(bars, 200, 299)).toEqual(averages.slice(200, 300));
  const own = drawType(layerOf(), { ...view, bars, from: 200, to: 299 });
  expect(own).toHaveLength(200);
  expect(own).toEqual(drawType(fromTheFirst, { ...view, bars, from: 200, to: 299 }));
  // The same with no bar loaded but the 64 before the view, while older ones exist.
  expect(drawType(layerOf(), { ...view, bars: bars.slice(136), from: 64, to: 163, complete: false })).toEqual(own);
});

test('a market that stands still: scrolling and an older page change no color', () => {
  for (const price of [9.01, 0]) {
    const falling = Array.from({ length: 100 }, (_, i) =>
      candle(price + 100 - i, price + 100 - i, price + 99 - i, price + 99 - i),
    );
    const still = Array.from({ length: 200 }, () => candle(price, price, price, price));
    const bars = [...falling, ...still];
    const colors = (from: number, bars: readonly Bar[], complete: boolean) =>
      drawType(layerOf(), { ...view, bars, from, to: bars.length - 1, complete }).map(({ color }) => color);
    const all = colors(100, bars, true);
    expect(all).toHaveLength(2 * 200);
    for (let from = 101; from < 300; from++) {
      expect(colors(from, bars, true)).toEqual(all.slice(2 * (from - 100)));
    }
    expect(colors(64, still, false)).toEqual(all.slice(2 * 64));
  }
});

const history = generateBars(400);
const loaded = history.slice(300);
/** Shows all of them. */
const range = { min: 50, max: 150 };

test('older bars exist: bar 63 is left out, bar 64 is drawn', () => {
  const layer = layerOf();
  const drawn = drawType(layer, { ...view, bars: loaded, from: 60, to: 70, complete: false });
  expect(drawn).toHaveLength(2 * 7);
  // The first four bars are 16 pixels wide each.
  expect(Math.min(...drawn.map(({ x }) => x))).toBeGreaterThan(4 * 16);
  expect(layer.range!(60, 70)).toEqual(layer.range!(64, 70));
  expect(layer.legend!(70)).toEqual(loading);
  drawType(layer, { ...view, bars: loaded, from: 64, to: 70, complete: false });
  expect(layer.legend!(70)).toBe(null);
});

test('then the page arrives: all 11, and those that were there have not moved', () => {
  const layer = layerOf();
  const before = drawType(layer, { ...view, bars: loaded, from: 60, to: 70, range, complete: false });
  const all = drawType(layer, { ...view, bars: history, from: 360, to: 370, range, complete: false });
  expect(all).toHaveLength(2 * 11);
  expect(all.slice(2 * 4)).toEqual(before);
  expect(layer.legend!(370)).toBe(null);
});

test('all bars are there: drawn from the first one, no row', () => {
  const layer = layerOf();
  expect(drawType(layer, { ...view, bars: history.slice(0, 5), from: 0, to: 4 })).toHaveLength(2 * 5);
  expect(layer.legend!(4)).toBe(null);
});

test('fewer than 64 bars and more to come: nothing, the row, range null', () => {
  const layer = layerOf();
  expect(drawType(layer, { ...view, bars: history.slice(0, 63), from: 0, to: 62, complete: false })).toEqual([]);
  expect(layer.legend!(62)).toEqual(loading);
  expect(layer.range!(0, 62)).toBe(null);
});

test('a live price changes the last candle only', () => {
  const layer = layerOf();
  const at = { ...view, from: 70, to: 99, range };
  const before = drawType(layer, { ...at, bars: loaded });
  const last = loaded.at(-1)!;
  const bars = [...loaded.slice(0, -1), { ...last, close: last.close + 3, high: last.high + 3 }];
  const after = drawType(layer, { ...at, bars });
  expect(after).toHaveLength(2 * 30);
  expect(after.slice(0, -2)).toEqual(before.slice(0, -2));
  expect(after.slice(-2)).not.toEqual(before.slice(-2));
});

test('an average at or below 0 on a logarithm goes to just below the pane', () => {
  const y = (price: number) => (price > 0 ? 50 - price : NaN);
  const asked = askedOf(layerOf(), [candle(-40, -40, -40, -40), candle(10, 10, 10, 10)], { from: 1, y });
  expect(asked).toEqual([
    [49.5, 40, 1, 61, UP],
    [46.5, 40, 7, 61, UP],
  ]);
});
