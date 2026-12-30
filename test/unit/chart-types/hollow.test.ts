import { describe, expect, test } from 'vitest';
import { hollowCandles } from '../../../src/chart-types/hollow.ts';
import type { Frame } from '../../../src/module-types.ts';
import type { Bar } from '../../../src/types.ts';
import { askedOf, DOWN, drawChart, drawType, UP } from '../../helpers/drawn-type.ts';
import { randomSource } from '../../helpers/markets.ts';

const settings = { color: undefined, lineWidth: 2, level: null };
const layer = hollowCandles.layer!(settings);
const candle = (open: number, high: number, low: number, close: number): Bar => ({ time: 0, open, high, low, close });
const flat = (price: number) => candle(price, price, price, price);

/** One candle after a bar that closed at `before`. */
const after = (before: number, bar: Bar, changes?: Partial<Frame>) =>
  askedOf(layer, [flat(before), bar], { from: 1, ...changes });

const outline = (color: number) => [
  [49.5, 70, 1, 11, color],
  [46.5, 80, 3, 1, color],
  [50.5, 80, 3, 1, color],
  [46.5, 89, 3, 1, color],
  [50.5, 89, 3, 1, color],
  [46.5, 81, 1, 8, color],
  [52.5, 81, 1, 8, color],
  [49.5, 89, 1, 6, color],
];
const filled = (color: number) => [
  [49.5, 70, 1, 25, color],
  [46.5, 80, 7, 10, color],
];

test('above its open: an outline', () => {
  expect(after(8, candle(10, 30, 5, 20))).toEqual(outline(UP));
});

test('the color is the close before, the hole is the own open', () => {
  const [rising, falling] = [candle(10, 30, 5, 20), candle(20, 30, 5, 10)];
  expect(after(25, rising)).toEqual(outline(DOWN));
  expect(after(5, falling)).toEqual(filled(UP));
  expect(after(25, falling)).toEqual(filled(DOWN));
  expect([after(20, rising), after(10, falling)]).toEqual([outline(UP), filled(UP)]);
});

test('open = close is filled', () => {
  expect(after(8, candle(20, 30, 5, 20))).toEqual([
    [49.5, 70, 1, 25, UP],
    [46.5, 80, 7, 0, UP],
  ]);
});

test('the first bar goes by its own open', () => {
  expect(askedOf(layer, [candle(10, 30, 5, 20)])).toEqual(outline(UP));
  expect(askedOf(layer, [candle(20, 30, 5, 10)])).toEqual(filled(DOWN));
});

test('the first bar is left out while older ones exist, because the close before it can change its color', () => {
  const [first, second] = [candle(10, 30, 5, 20), candle(20, 30, 5, 10)];
  const more = { from: 0, barWidth: 10, dpr: 1, height: 100, range: { min: 0, max: 100 } };
  const own = hollowCandles.layer!(settings);
  const loaded = drawType(own, { ...more, bars: [first, second], to: 1, complete: false });
  expect(loaded).toHaveLength(2);
  expect(own.legend?.(1)).toEqual({ key: 'loading', label: 'Loading older prices', values: [], always: true });
  // With the first bar out of view nothing is missing.
  expect(drawType(own, { ...more, bars: [first, second], from: 1, to: 1, complete: false })).toHaveLength(2);
  expect(own.legend?.(1)).toBe(null);
  const all = drawType(own, { ...more, bars: [flat(25), first, second], from: 1, to: 2 });
  expect(all).toHaveLength(8 + 2);
  // It is down now, and by its own open it was up.
  expect(new Set(all.slice(0, 8).map(({ color }) => color))).toEqual(new Set([DOWN]));
  expect(all.slice(8)).toEqual(loaded);
  expect(own.legend?.(2)).toBe(null);
  // Nothing comes before the first bar of the symbol.
  expect(drawType(own, { ...more, bars: [first, second], to: 1 })).toHaveLength(8 + 2);
});

test('the bar left of the view is the close before', () => {
  expect(layer.history).toBe(1);
  const bars = [...Array.from({ length: 5 }, (_, i) => flat(10 + 5 * i)), candle(10, 30, 5, 20)];
  expect(askedOf(layer, bars, { from: 5 })).toEqual(outline(DOWN));
});

test('no room for a hole: filled', () => {
  const rising = candle(10, 30, 5, 20);
  expect(after(8, rising, { bodyWidth: 2 })).toEqual([
    [49.5, 70, 1, 25, UP],
    [49, 80, 2, 10, UP],
  ]);
  expect(after(8, candle(18, 30, 5, 20))).toEqual([
    [49.5, 70, 1, 25, UP],
    [46.5, 80, 7, 2, UP],
  ]);
  // Three times the thickness has room, in both directions.
  expect(after(8, candle(17, 30, 5, 20), { bodyWidth: 3 })).toHaveLength(8);
});

test('without wicks: an outline of 1 px', () => {
  expect(after(8, candle(10, 30, 5, 20), { wickWidth: 0 })).toEqual([
    [46.5, 80, 3.5, 1, UP],
    [50, 80, 3.5, 1, UP],
    [46.5, 89, 3.5, 1, UP],
    [50, 89, 3.5, 1, UP],
    ...outline(UP).slice(5, 7),
  ]);
  expect(after(8, candle(10, 30, 5, 20), { wickWidth: 0, bodyWidth: 2 })).toEqual([[49, 80, 2, 10, UP]]);
});

test('a price without a place goes to just below the pane', () => {
  const y = (price: number) => (price > 0 ? 100 - price : NaN);
  const asked = after(8, candle(10, 30, -5, 20), { y });
  expect(asked.at(-1)).toEqual([49.5, 89, 1, 12, UP]);
  // The sides of a body that goes on below it reach down to there, less the edge that nobody sees.
  expect(after(8, candle(-10, 30, -15, 20), { y })[5]).toEqual([46.5, 81, 1, 19, UP]);
  expect(after(8, candle(-20, -5, -30, -10), { y })).toEqual([]);
});

describe.each([1, 1.25, 1.5, 2, 3])('dpr %d', (dpr) => {
  type Rect = ReturnType<typeof drawType>[number];
  const pixelsOf = (rects: readonly Rect[]) =>
    rects.flatMap(({ x, y, w, h }) =>
      Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`),
    );
  const thick = Math.floor(dpr);
  const random = randomSource(3);
  /** Rising, with room for a hole. A wick can be shorter than a pixel, or not there. */
  const rising = [
    // On half a pixel of the screen at 1.25 and at 1.5. Other prices there can move an edge by a pixel.
    candle(20, 80, 10, 70),
    candle(21, 79, 9, 65),
    candle(20.4, 79.6, 9.2, 60.8),
    ...Array.from({ length: 200 }, (_, i) => {
      const open = 10 + 40 * random();
      const close = open + 5 + 30 * random();
      const wick = [0, 0.5, 2, 10][i % 4]!;
      return candle(open, close + wick * random(), open - wick * random(), close);
    }),
  ];
  const one = (bar: Bar, more: { range?: { min: number; max: number }; barWidth?: number } = {}) => {
    const view = { bars: [bar], from: 0, to: 0, barWidth: 13, dpr, height: 100, range: { min: 0, max: 100 }, ...more };
    return { own: drawType(layer, view), ours: drawChart(view) };
  };

  /** The pixels of the candle of the chart without those of the hole. `cut`: the lower edge of the body is below the pane. */
  const outlineOf = ([wick, body]: readonly Rect[], cut = false) => {
    const { x, y, w, h } = body!;
    const hole = { x: x + thick, y: y + thick, w: w - 2 * thick, h: cut ? h - thick : h - 2 * thick, color: 0 };
    const empty = new Set(h > thick ? pixelsOf([hole]) : []);
    return new Set(pixelsOf([wick!, body!]).filter((pixel) => !empty.has(pixel)));
  };

  test('the hole is empty', () => {
    for (const bar of rising) {
      const { own, ours } = one(bar);
      expect(own).toHaveLength(8);
      const pixels = pixelsOf(own);
      expect(new Set(pixels).size).toBe(pixels.length);
      expect(new Set(pixels)).toEqual(outlineOf(ours));
    }
  });

  test('a body of three wicks still has a hole', () => {
    const bodies = Array.from({ length: 60 }, (_, i) => one(candle(20, 80, 10, 70), { barWidth: 4 + i / 5 }));
    const widths = bodies.map(({ ours }) => ours[1]!.w / thick);
    expect(widths).toContain(3);
    expect(bodies.map(({ own }) => own.length)).toEqual(widths.map((width) => (width >= 3 ? 8 : width > 1 ? 2 : 1)));
  });

  test('cut by the pane it stands where the filled one stands', () => {
    for (let min = 60.01; min <= 72; min += 0.047) {
      const { own, ours } = one(candle(20, 80, 10, 70), { range: { min, max: min + 40 } });
      // Of the body nothing but its upper edge and its sides can be seen.
      expect(new Set(pixelsOf(own))).toEqual(ours.length > 1 ? outlineOf(ours, true) : new Set(pixelsOf(ours)));
    }
  });
});
