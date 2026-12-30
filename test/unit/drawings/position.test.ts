import { expect, test, vi } from 'vitest';
import { longPosition, shortPosition, type Px } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { pane, texts } from '../../helpers/drawings/pane.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const [target, stop] = ['#111111', '#222222'];

type Prices = readonly [entry: number, target: number, stop: number];
const shapesOf = (tool: typeof longPosition | typeof shortPosition, prices: Prices, [from, to] = [50, 150]) =>
  tool.shapes({
    ...pane,
    points: [
      [from!, pane.y(prices[0])],
      [to!, pane.y(prices[1])],
      [to!, pane.y(prices[2])],
    ],
    prices,
    bars: [1, 11, 11],
    inputs: { target, stop },
  });
const wordsOf = (...given: Parameters<typeof shapesOf>) => texts(shapesOf(...given)).map(([words]) => words);

test('a long position: a box to the target, one to the stop, and what each of them is worth', () => {
  const box = (from: number, to: number): readonly Px[] => [
    [50, from],
    [150, from],
    [150, to],
    [50, to],
  ];
  expect(shapesOf(longPosition, [160, 176, 152])).toEqual([
    { fill: box(40, 24), color: target },
    { fill: box(40, 48), color: stop },
    { text: 'Target: 176.0 (+10.00%)', at: [100, 12], align: 'center', color: target },
    { text: 'Stop: 152.0 (-5.00%)', at: [100, 60], align: 'center', color: stop },
    { text: 'Risk/reward 1:2.00', at: [100, 40], align: 'center', color: target },
  ]);
});

test('a short position is one upside down', () => {
  expect(wordsOf(shortPosition, [100, 90, 105])).toEqual([
    'Target: 90.0 (-10.00%)',
    'Stop: 105.0 (+5.00%)',
    'Risk/reward 1:2.00',
  ]);
  const places = texts(shapesOf(shortPosition, [160, 144, 168])).map(([, x, y]) => [x, y]);
  expect(places).toEqual([
    [100, 68],
    [100, 20],
    [100, 40],
  ]);
});

test('no ratio for a target or a stop that is on the wrong side or at the entry', () => {
  const hasRatio = (tool: typeof longPosition | typeof shortPosition, target: number, stop: number) =>
    wordsOf(tool, [100, target, stop]).some((words) => words.startsWith('Risk'));
  for (const [target, stop, isLong, isShort] of [
    [110, 95, true, false],
    [90, 105, false, true],
    [110, 105, false, false],
    [90, 95, false, false],
    [100, 95, false, false],
    [100, 105, false, false],
    [110, 100, false, false],
    [90, 100, false, false],
  ] as const) {
    expect([hasRatio(longPosition, target, stop), hasRatio(shortPosition, target, stop)]).toEqual([isLong, isShort]);
  }
});

test('no percentages for an entry that is not above 0', () => {
  expect(wordsOf(longPosition, [0, 10, -5])).toEqual(['Target: 10.0', 'Stop: -5.0', 'Risk/reward 1:2.00']);
  expect(wordsOf(longPosition, [-10, 10, -15])).toEqual(['Target: 10.0', 'Stop: -15.0', 'Risk/reward 1:4.00']);
});

test('before the stop is set there is only the target', () => {
  // What is missing has the place and the price of the last point.
  const shapes = shapesOf(longPosition, [160, 176, 176]);
  expect([shapes.length, texts(shapes).map(([words]) => words)]).toEqual([2, ['Target: 176.0 (+10.00%)']]);
});

test('three clicks draw one, and its right edge has one time', () => {
  const chart = new DrawingChart({ available: [longPosition] });
  chart.pick('long-position');
  chart.click(355, 150);
  chart.click(455, 75);
  chart.click(400, 180);
  const [{ drawing }] = chart.api.now.drawings as [(typeof chart.api.now.drawings)[number]];
  expect(drawing.points.map(({ price }) => price)).toEqual([50, 55, 48]);
  expect(drawing.points[2]!.time).toBe(drawing.points[1]!.time);
  expect(chart.fills.map(([upper]) => upper.filter((_, i) => i % 2 === 0))).toEqual([
    [355, 455],
    [355, 455],
  ]);
  // The handle of the stop is at the right edge, not where the third click was.
  chart.pull([455, 180], [475, 195]);
  expect(chart.api.now.drawings[0]!.drawing.points.map(({ price }) => price)).toEqual([50, 55, 47]);
});
