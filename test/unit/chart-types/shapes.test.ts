import { expect, test } from 'vitest';
import { chartType } from '../../../src/chart-types/attach.ts';
import { bars } from '../../../src/chart-types/bars.ts';
import { area, line } from '../../../src/chart-types/line.ts';
import type { Frame } from '../../../src/module-types.ts';
import { DrawList } from '../../../src/render/draw-list.ts';
import { createPainter } from '../../../src/render/pane-painter.ts';
import type { Bar } from '../../../src/types.ts';
import { drawnStrips } from '../../helpers/drawn.ts';
import { themeOf } from '../../helpers/fake-module.ts';
import { TypeChart } from '../../helpers/type-chart.ts';

const { up: UP, down: DOWN, text: TEXT } = themeOf('default');
const candle = (open: number, high: number, low: number, close: number): Bar => ({ time: 0, open, high, low, close });
const closing = (...closes: number[]) => closes.map((close) => candle(1, 99, 1, close));

/** The rectangles of one bar. */
const drawnBar = (bar: Bar, at?: Partial<Frame>) =>
  new TypeChart(chartType({ available: [bars], controls: false })).frame([bar], at)!.rects;

/** The points of the line, which is the only shape. */
function pointsOf(list: readonly Bar[], at?: Partial<Frame>) {
  const { rects, lines, fills } = new TypeChart(chartType({ available: [line], controls: false })).frame(list, at)!;
  expect([rects, lines, fills]).toEqual([[], [[expect.any(Array), 2, TEXT]], []]);
  return lines[0]![0];
}

test('a bar: open left, close right', () => {
  expect(drawnBar(candle(10, 30, 5, 20))).toEqual([
    [49.5, 70, 1, 26, UP],
    [46.5, 90, 3, 1, UP],
    [50.5, 80, 3, 1, UP],
  ]);
});

test('a bar that falls is down, one with open = close is up', () => {
  expect(drawnBar(candle(20, 30, 5, 10))).toEqual([
    [49.5, 70, 1, 26, DOWN],
    [46.5, 80, 3, 1, DOWN],
    [50.5, 90, 3, 1, DOWN],
  ]);
  expect(drawnBar(candle(20, 20, 20, 20))).toEqual([
    [49.5, 80, 1, 1, UP],
    [46.5, 80, 3, 1, UP],
    [50.5, 80, 3, 1, UP],
  ]);
});

test('no room for ticks: only high to low', () => {
  expect(drawnBar(candle(10, 30, 5, 20), { bodyWidth: 1 })).toEqual([[49.5, 70, 1, 26, UP]]);
});

test('wicks: false: high to low all the same, 1 px', () => {
  expect(drawnBar(candle(10, 30, 5, 20), { wickWidth: 0 })).toEqual(drawnBar(candle(10, 30, 5, 20)));
  expect(drawnBar(candle(10, 30, 5, 20), { wickWidth: 2, bodyWidth: 8 })).toEqual([
    [49, 70, 2, 27, UP],
    [46, 90, 3, 2, UP],
    [51, 80, 3, 2, UP],
  ]);
});

test('wicks: false: no ticks of less than 1 px, because the stem could hide the left one at a density of 1.5', () => {
  const rising = candle(10, 30, 5, 20);
  expect(drawnBar(rising, { wickWidth: 0, bodyWidth: 2 })).toEqual([[49.5, 70, 1, 26, UP]]);
  expect(drawnBar(rising, { wickWidth: 0, bodyWidth: 3 })).toHaveLength(3);
  // Next to a wick there are whole device pixels, here one of density 2.
  expect(drawnBar(rising, { wickWidth: 0.5, bodyWidth: 1.5 })).toHaveLength(3);
});

test('a bar at the lower edge of the pane is inside of it, as the line of the last price', () => {
  expect(drawnBar(candle(0, 0, 0, 0))).toEqual([
    [49.5, 99, 1, 1, UP],
    [46.5, 99, 3, 1, UP],
    [50.5, 99, 3, 1, UP],
  ]);
  // Below it is below it.
  expect(drawnBar(candle(-1, -1, -1, -1))[0]).toEqual([49.5, 101, 1, 1, UP]);
});

test('only the bars in view', () => {
  const chart = new TypeChart(chartType({ available: [bars], controls: false }));
  const list = Array.from({ length: 10 }, (_, i) => candle(i, 99, 0, 50));
  const stems = chart.frame(list, { from: 3, to: 5, bodyWidth: 1 })!.rects;
  expect(stems.map(([x]) => x)).toEqual([79.5, 89.5, 99.5]);
});

test('a line goes one bar beyond both ends, and not beyond the data', () => {
  const list = closing(0, 1, 2, 3, 4, 5, 6, 7, 8, 9);
  const points = (first: number, last: number) =>
    Array.from({ length: last - first + 1 }, (_, i) => [50 + 10 * (first + i), 100 - (first + i)]).flat();
  expect(pointsOf(list, { from: 3, to: 5 })).toEqual(points(2, 6));
  expect(pointsOf(list, { from: 0, to: 9 })).toEqual(points(0, 9));
});

test('one bar is a dot', () => {
  expect(pointsOf(closing(20))).toEqual([50, 80, 50, 80]);
});

test('an area ends on its line, and at the lower edge', () => {
  const y = (price: number) => (price > 0 ? 100 - price : NaN);
  // The last price has no place, and is just below the pane.
  const closes = [50, 80, 60, 70, 70, 91];
  const bottom = [50, 90, 60, 90, 70, 90];
  for (const [color, lineWidth] of [
    [undefined, 2],
    ['#ff0000', 3],
  ] as const) {
    const chart = new TypeChart(chartType({ available: [area], controls: false, color, lineWidth }));
    expect(chart.frame(closing(20, 30, -5), { height: 90, y })).toEqual({
      rects: [],
      lines: [[closes, lineWidth, color ?? TEXT]],
      fills: [[closes, bottom, color ?? TEXT, 0.26, { full: 0, none: 90 }]],
      order: ['fill', 'line'],
    });
  }
});

test('one bar has no area and a dot', () => {
  const { lines, fills } = new TypeChart(chartType({ available: [area], controls: false })).frame(closing(20))!;
  expect(lines).toEqual([[[50, 80, 50, 80], 2, TEXT]]);
  const list = new DrawList();
  const painter = createPainter(list, { top: 0, width: 100, height: 100, dpr: 1 }, () => 1);
  for (const fill of fills) {
    painter.fill(...fill);
  }
  expect(drawnStrips(list)).toEqual([]);
});

test('a price without a place goes to just below the pane', () => {
  const y = (price: number) => (price > 0 ? 100 - price : NaN);
  expect(pointsOf(closing(20, -37.63), { y })).toEqual([50, 80, 60, 101]);
  expect(drawnBar(candle(18, 20, -40, -37.63), { y })).toEqual([
    [49.5, 80, 1, 22, DOWN],
    [46.5, 82, 3, 1, DOWN],
    [50.5, 101, 3, 1, DOWN],
  ]);
});
