import { expect, test, vi } from 'vitest';
import {
  arrowDown,
  arrowUp,
  cyclicLines,
  fibonacciTimeZones,
  priceLabel,
  rectangle,
  timeRange,
  type FillShape,
  type LineShape,
  type Px,
  type Shape,
} from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { TIMES } from '../../helpers/drawings/frames.ts';
import { pane, texts } from '../../helpers/drawings/pane.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const color = '#8b5cf6';
const between = (x0: number, x1: number) =>
  ({
    ...pane,
    points: [
      [x0, 90],
      [x1, 10],
    ],
    prices: [110, 190],
    bars: [1, 2],
  }) as const;
const linesOf = (shapes: readonly Shape[]) => shapes.filter((shape): shape is LineShape => 'line' in shape);
const xsOf = (shapes: readonly Shape[]) => linesOf(shapes).map(({ line: [[x]] }) => x);
const cornersOf = (shapes: readonly Shape[]) => (shapes[0] as FillShape).fill;
const rangeOf = (corners: readonly Px[]) => [
  Math.min(...corners.map(([x]) => x)),
  Math.max(...corners.map(([x]) => x)),
];

test('a zone: a rectangle that goes on, with words and the middle of its prices', () => {
  const zone = (x0: number, x1: number, inputs: object) =>
    rectangle.shapes({
      ...between(x0, x1),
      inputs: { text: 'Supply', color, extend: 'right', middle: 'dashed', ...inputs },
    });
  const shapes = zone(50, 20, {});
  // Its right edge is out of the picture.
  expect(rangeOf(cornersOf(shapes))).toEqual([20, 310]);
  expect(linesOf(shapes)).toEqual([
    {
      line: [
        [20, 50],
        [310, 50],
      ],
      color,
      dashed: true,
    },
  ]);
  expect(texts(shapes)).toEqual([['Supply', 26, 22]]);
  expect(rangeOf(cornersOf(zone(20, 50, { extend: 'both' })))).toEqual([-10, 310]);
  expect(linesOf(zone(20, 50, { middle: 'solid' }))[0]!.dashed).toBe(false);
  // The words stay while something of it is seen.
  expect(texts(zone(-80, -20, {}))).toEqual([['Supply', 6, 22]]);
  expect(texts(zone(-80, -20, { extend: 'none' }))).toEqual([]);
  // One that begins right of the picture does not turn around.
  expect(rangeOf(cornersOf(zone(400, 450, {})))).toEqual([400, 450]);
});

test('a time range has all prices, and its words at the bottom', () => {
  const shapes = timeRange.shapes({ ...between(80, 30), inputs: { text: 'News', color } });
  expect(cornersOf(shapes)).toEqual([
    [80, -10],
    [30, -10],
    [30, 110],
    [80, 110],
  ]);
  expect(texts(shapes)).toEqual([['News', 36, 88]]);
  expect(texts(timeRange.shapes({ ...between(-9, -3), inputs: { text: 'News', color } }))).toEqual([]);
  expect(timeRange.shapes({ ...between(80, 30), inputs: { text: '', color } })).toHaveLength(1);
  // Half of it has left the picture.
  expect(texts(timeRange.shapes({ ...between(60, -20), inputs: { text: 'News', color } }))).toEqual([['News', 6, 88]]);
});

test('the time zones of Fibonacci count from the first point, also to the left', () => {
  const levels = fibonacciTimeZones.inputs.levels.default;
  const zones = (x0: number, x1: number) =>
    fibonacciTimeZones.shapes({ ...between(x0, x1), inputs: { color, levels: x0 === 9 ? '0 2.5' : levels } });
  expect(xsOf(zones(20, 30))).toEqual([20, 30, 40, 50, 70, 100, 150, 230, 360, 570, 910, 1460]);
  expect(texts(zones(20, 30)).slice(3, 5)).toEqual([
    ['3', 54, 88],
    ['5', 74, 88],
  ]);
  expect(xsOf(zones(200, 190)).slice(0, 5)).toEqual([200, 190, 180, 170, 150]);
  expect(xsOf(zones(9, 19))).toEqual([9, 34]);
  // The second point is not set yet.
  expect(zones(20, 20)).toEqual([
    {
      line: [
        [20, 0],
        [20, 100],
      ],
      color,
    },
  ]);
});

test('cyclic lines fill the picture to the side of the second point, and never make a wall', () => {
  const cycles = (x0: number, x1: number) =>
    xsOf(cyclicLines.shapes({ ...between(x0, x1), inputs: { color, width: 2, style: 'solid' } }));
  expect(cycles(50, 120)).toEqual([50, 120, 190, 260]);
  expect(cycles(120, 50)).toEqual([120, 50]);
  expect(cycles(-1000, -900)).toEqual([0, 100, 200, 300]);
  expect(cycles(400, 300)).toEqual([300, 200, 100, 0]);
  expect(cycles(400, 500)).toEqual([]);
  expect(cycles(20, 20)).toEqual([20]);
  // Of lines 1.5 px apart every fourth one, and always the same ones.
  const many = cycles(0, 1.5);
  expect(many.slice(0, 3)).toEqual([0, 6, 12]);
  expect(many).toHaveLength(51);
  expect(cycles(0, 1e-7).length).toBeLessThanOrEqual(76);
  const [thick, next] = linesOf(
    cyclicLines.shapes({ ...between(0, 4), inputs: { color, width: 10, style: 'dashed' } }),
  );
  expect(next!.line[0][0] - thick!.line[0][0]).toBe(16);
  expect(thick).toMatchObject({ width: 10, dashed: true });
  expect(
    linesOf(cyclicLines.shapes({ ...between(0, 40), inputs: { color, width: 2, style: 'solid' } }))[0]!.dashed,
  ).toBe(false);
});

test('a price label has the price of its point', () => {
  const at = { ...pane, points: [[100, 40]], prices: [160], bars: [1] } as const;
  const label = priceLabel.shapes({ ...at, inputs: { text: '', color, size: '14' } });
  expect(texts(label)).toEqual([['160.0', 116, 40]]);
  expect(linesOf(label)[0]!.line).toEqual([
    [100, 40],
    [110, 40],
  ]);
  expect(priceLabel.shapes({ ...at, inputs: { text: 'High', color, size: '24' } })[1]).toMatchObject({
    text: 'High 160.0',
    size: 24,
  });
});

test('the tip of an arrow is at its point, and the words are behind it', () => {
  const at = { ...pane, points: [[100, 40]], prices: [160], bars: [1], inputs: { text: 'Buy', color } } as const;
  const [up, down] = [arrowUp, arrowDown].map((tool) => tool.shapes(at));
  expect(cornersOf(up!)).toEqual([
    [100, 40],
    [107, 49],
    [93, 49],
  ]);
  expect(cornersOf(down!).map(([, y]) => y)).toEqual([40, 31, 31]);
  expect([up!, down!].map((shapes) => linesOf(shapes)[0]!.line.map(([, y]) => y))).toEqual([
    [49, 58],
    [31, 22],
  ]);
  expect([xsOf(up!), texts(up!), texts(down!)]).toEqual([[100], [['Buy', 100, 72]], [['Buy', 100, 8]]]);
  expect(texts(arrowUp.shapes({ ...at, inputs: { text: '', color } }))).toEqual([]);
});

test('each of them on a chart: drawn by hand, stored and seen again', () => {
  const tools = [timeRange, fibonacciTimeZones, cyclicLines, priceLabel, arrowUp, arrowDown];
  const chart = new DrawingChart({ available: tools });
  for (const { id, points } of tools) {
    chart.pick(id);
    chart.click(300, 100);
    if (points === 2) {
      chart.click(400, 150);
    }
    expect(chart.api.now).toMatchObject({ tool: null, selected: chart.api.now.drawings[0]!.drawing.key });
    chart.api.select(null);
    chart.paint();
    expect(chart.lines.length).toBeGreaterThan(0);
    // The page is opened again.
    const next = new DrawingChart({ available: tools });
    next.host.kept.replace(JSON.parse(JSON.stringify(chart.saved)))();
    next.paint();
    expect([next.lines, next.texts]).toEqual([chart.lines, chart.texts]);
    chart.api.removeAll();
  }
});

test('lines that go on ask for the older bars that they begin in', () => {
  const chart = new DrawingChart({ available: [cyclicLines] });
  const points = [TIMES[0]! - 5 * 3_600_000, TIMES[10]!].map((time) => ({ time, price: 50 }));
  chart.api.add({ tool: 'cyclic-lines', points: points as never });
  chart.paint();
  expect(chart.history).toBeGreaterThan(0);
});
