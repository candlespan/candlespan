import { expect, test } from 'vitest';
import { chartType } from '../../../src/chart-types/attach.ts';
import { baseline } from '../../../src/chart-types/baseline.ts';
import { defineChartType } from '../../../src/chart-types/define.ts';
import { line } from '../../../src/chart-types/line.ts';
import type { Frame } from '../../../src/module-types.ts';
import type { Bar } from '../../../src/types.ts';
import { themeOf } from '../../helpers/fake-module.ts';
import { TypeChart } from '../../helpers/type-chart.ts';

const { up: UP, down: DOWN, text: TEXT } = themeOf('default');
const GAP = [NaN, NaN];
const closing = (...closes: number[]): Bar[] => closes.map((close) => ({ time: 0, open: 1, high: 99, low: 1, close }));

/** What the type draws around the price 20, at y = 80, or around another one. Bar 0 is at x = 50, the next one at 60. */
function drawn(
  closes: readonly number[],
  { level = 20, color, at }: { level?: number | null; color?: string; at?: Partial<Frame> } = {},
) {
  const type = defineChartType({ ...baseline, layer: (settings) => baseline.layer!({ ...settings, level }) });
  const chart = new TypeChart(chartType({ available: [type], controls: false, color }));
  const shapes = chart.frame(closing(...closes), at)!;
  expect(chart.errors).toEqual([]);
  return shapes;
}

test('both sides, and where they meet', () => {
  const { lines, fills, order } = drawn([10, 30, 10]);
  expect(lines).toEqual([
    [[...GAP, 55, 80, 60, 70, 65, 80, ...GAP], 2, UP],
    [[50, 90, 55, 80, ...GAP, 65, 80, 70, 90], 2, DOWN],
  ]);
  const level = [50, 80, 55, 80, 60, 80, 65, 80, 70, 80];
  expect(fills).toEqual([
    [[50, 80, 55, 80, 60, 70, 65, 80, 70, 80], level, UP, 0.16],
    [[50, 90, 55, 80, 60, 80, 65, 80, 70, 90], level, DOWN, 0.16],
  ]);
  expect(order.filter((each, i) => each !== order[i - 1])).toEqual(['fill', 'rect', 'line']);
});

test('a longer run on the other side is one gap', () => {
  expect(drawn([10, 30, 30, 30, 10, 10]).lines).toEqual([
    [[...GAP, 55, 80, 60, 70, 70, 70, 80, 70, 85, 80, ...GAP], 2, UP],
    [[50, 90, 55, 80, ...GAP, 85, 80, 90, 90, 100, 90], 2, DOWN],
  ]);
});

test('without a level it is the line, and so it is on a chart that has none', () => {
  const list = closing(10, 30, 10);
  const [own, other] = [baseline, line].map((type) =>
    new TypeChart(chartType({ available: [type], controls: false })).frame(list),
  );
  expect(own).toEqual(other);
  expect(drawn([10, 30, 10], { level: null })).toEqual(other);
});

test('a side without a close is not painted', () => {
  for (const [closes, color] of [
    [[30, 40], UP],
    [[5, 10], DOWN],
  ] as const) {
    const { lines, fills } = drawn(closes);
    expect([lines.map(([, , css]) => css), fills.map(([, , css]) => css)]).toEqual([[color], [color]]);
  }
});

test('a close at the level is above', () => {
  expect(drawn([20, 20]).lines).toEqual([[[50, 80, 60, 80], 2, UP]]);
  expect(drawn([10, 20, 10]).lines.at(-1)).toEqual([[50, 90, 60, 80, ...GAP, 60, 80, 70, 90], 2, DOWN]);
});

test('the level is dashed, in the color of the option', () => {
  for (const color of [undefined, '#123456']) {
    const { rects, lines } = drawn([10, 30], { color: color! });
    expect(rects).toEqual(Array.from({ length: 20 }, (_, i) => [5 * i, 80, 2, 1, color ?? TEXT]));
    expect(lines.map(([, , css]) => css)).toEqual([UP, DOWN]);
  }
});

test('one bar is a dot in the color of its side', () => {
  expect(drawn([30]).lines).toEqual([[[50, 70, 50, 70], 2, UP]]);
  expect(drawn([10]).lines).toEqual([[[50, 90, 50, 90], 2, DOWN]]);
});

test('a level at or below 0 on a logarithm is just below the pane, and all is above it', () => {
  const y = (price: number) => (price > 0 ? 100 - price : NaN);
  const { rects, lines, fills } = drawn([10, 30], { level: 0, at: { y } });
  expect(lines).toEqual([[[50, 90, 60, 70], 2, UP]]);
  expect([fills[0]![1], rects[0]]).toEqual([
    [50, 101, 60, 101],
    [0, 101, 2, 1, TEXT],
  ]);
});
