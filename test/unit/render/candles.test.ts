// Candles with a hole.
import { expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { drawCandles } from '../../../src/render/candles.ts';
import { DrawList } from '../../../src/render/draw-list.ts';
import type { Bar } from '../../../src/types.ts';
import { drawnRects } from '../../helpers/drawn.ts';

const candle = (open: number, high: number, low: number, close: number): Bar => ({ time: 0, open, high, low, close });

/** One candle in a pane of 100 pixels, where a price stands at 100 - price. */
function drawn(bar: Bar, { dpr = 1, barWidth = 10, hollow = true, wicks = true } = {}) {
  const list = new DrawList();
  const view = { barWidth, rightOffset: 0 };
  const input = { dpr, view, bars: [bar], visible: { from: 0, to: 0 }, colors: { grid: 1, text: 4, up: 2, down: 3 } };
  const y = (price: number) => Math.round((100 - price) * dpr);
  const start = (price: number, size: number) => Math.min(y(price), 100 * dpr - size);
  drawCandles(list, { ...input, config: resolveConfig({ candles: { hollow, wicks } }) }, { x: () => 50, y, start });
  return drawnRects(list);
}

/** How often each pixel is painted. */
function pixels(rects: ReturnType<typeof drawn>): Map<string, number> {
  const painted = new Map<string, number>();
  for (const { x, y, w, h } of rects) {
    for (let i = x; i < x + w; i++) {
      for (let j = y; j < y + h; j++) {
        painted.set(`${i},${j}`, (painted.get(`${i},${j}`) ?? 0) + 1);
      }
    }
  }
  return painted;
}

test.each([1, 2, 3])(
  'dpr %d: a close above the open is the filled candle without its inside, and nothing is painted twice',
  (dpr) => {
    const bar = candle(40, 80, 20, 60);
    for (const wicks of [true, false]) {
      const [hollow, filled] = [true, false].map((hollow) => pixels(drawn(bar, { dpr, hollow, wicks })));
      const body = drawn(bar, { dpr, hollow: false, wicks: false })[0]!;
      const inside = ([x, y]: readonly number[]) =>
        x! >= body.x + dpr && x! < body.x + body.w - dpr && y! >= body.y + dpr && y! < body.y + body.h - dpr;
      const wanted = [...filled!.keys()].filter((at) => !inside(at.split(',').map(Number)));
      expect(new Set(hollow!.keys())).toEqual(new Set(wanted));
      expect(Math.max(...hollow!.values())).toBe(1);
      expect(filled!.size - hollow!.size).toBe((body.w - 2 * dpr) * (body.h - 2 * dpr));
    }
  },
);

test('a close below the open or at it is filled', () => {
  for (const bar of [candle(60, 80, 20, 40), candle(50, 80, 20, 50)]) {
    expect(drawn(bar)).toHaveLength(2);
    expect(drawn(bar)).toEqual(drawn(bar, { hollow: false }));
  }
});

test('without room for a hole it is filled', () => {
  const same = (bar: Bar, look: object) =>
    JSON.stringify(drawn(bar, look)) === JSON.stringify(drawn(bar, { ...look, hollow: false }));
  // A body that is 1 wide, and one that is 3.
  expect([same(candle(40, 80, 20, 60), { barWidth: 4 }), same(candle(40, 80, 20, 60), { barWidth: 5 })]).toEqual([
    true,
    false,
  ]);
  // 2 and 3 high.
  expect([same(candle(40, 80, 20, 42), {}), same(candle(40, 80, 20, 43), {})]).toEqual([true, false]);
});
