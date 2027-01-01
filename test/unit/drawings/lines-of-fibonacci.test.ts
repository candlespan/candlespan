import { expect, test, vi } from 'vitest';
import { curve, fibonacciChannel, fibonacciFan, type LineShape, type Px, type Shape } from '../../../src/drawings.ts';
import { DrawingChart } from '../../helpers/drawings/drawn.ts';
import { pane, texts } from '../../helpers/drawings/pane.ts';
import { readColor } from '../../helpers/read-color.ts';

vi.mock('../../../src/render/css-color.ts', () => ({ cssColors: () => readColor }));

const color = '#8b5cf6';
const linesOf = (shapes: readonly Shape[]) => shapes.filter((shape): shape is LineShape => 'line' in shape);
const placesOf = (shapes: readonly Shape[]) => linesOf(shapes).map(({ line }) => line);

const channelOf = (points: readonly [Px, Px, Px], extend: 'none' | 'right' | 'both' = 'none', levels = '0 0.5 2') =>
  fibonacciChannel.shapes({
    ...pane,
    points,
    prices: [0, 0, 0],
    bars: [1, 2, 3],
    inputs: { color, extend, levels },
  });

test('a channel of Fibonacci: each level is that part of the way to the third point', () => {
  // The line goes up by 1 px in 2, and at x = 80 the third point is 40 px below it.
  const shapes = channelOf([
    [20, 60],
    [100, 20],
    [80, 70],
  ]);
  expect(placesOf(shapes)).toEqual([
    [
      [20, 60],
      [100, 20],
    ],
    [
      [20, 80],
      [100, 40],
    ],
    [
      [20, 140],
      [100, 100],
    ],
  ]);
  // 9 px above its line, 4 px behind the start.
  expect(texts(shapes)).toEqual([
    ['0', 24, 49],
    ['0.5', 24, 69],
    ['2', 24, 129],
  ]);
  expect(linesOf(shapes).map(({ extend }) => extend)).toEqual([undefined, undefined, undefined]);
});

test('the levels of a channel stand at the left as long as something of it is seen', () => {
  const points = [
    [-100, 60],
    [-20, 20],
    [-40, 70],
  ] as const;
  expect(texts(channelOf(points))).toEqual([]);
  // One end of it is still there.
  expect(
    texts(
      channelOf([
        [-100, 60],
        [0, 10],
        [-40, 70],
      ]),
    )[0],
  ).toEqual(['0', 4, -1]);
  const right = channelOf(points, 'right');
  expect(linesOf(right)[0]!.extend).toBe('right');
  expect(texts(right)[0]).toEqual(['0', 4, -1]);
  // Drawn from the right to the left it is the same, and to both sides the levels stand at the edge.
  expect(
    texts(
      channelOf([
        [100, 20],
        [20, 60],
        [80, 70],
      ]),
    )[0],
  ).toEqual(['0', 24, 49]);
  expect(
    texts(
      channelOf(
        [
          [20, 60],
          [100, 20],
          [80, 70],
        ],
        'both',
      ),
    )[0],
  ).toEqual(['0', 4, 59]);
});

test('the levels of a steep channel stand at its lines, and not far above them', () => {
  const steep = (extend?: 'right') =>
    texts(
      channelOf(
        [
          [50, 250],
          [52, 50],
          [70, 150],
        ],
        extend,
      ),
    );
  expect(steep()[0]).toEqual(['0', 52, 41]);
  expect(steep('right')[0]).toEqual(['0', 54, -159]);
});

test('while the third point stands on the line, the levels are not written over each other', () => {
  for (let x = 1; x < 200; x += 7) {
    const [a, b]: [Px, Px] = [
      [x / 3, 60.1],
      [x / 3 + 71.3, 20.7],
    ];
    expect(channelOf([a, b, b])).toHaveLength(1);
    expect(channelOf([a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]])).toHaveLength(1);
  }
});

test('an upright channel has its lines side by side, and one without a third point is one line', () => {
  const upright = channelOf(
    [
      [50, 80],
      [50, 10],
      [70, 40],
    ],
    'right',
  );
  expect(placesOf(upright).map(([[x0, y0], [x1, y1]]) => [x0, y0, x1, y1])).toEqual([
    [50, 80, 50, 10],
    [60, 80, 60, 10],
    [90, 80, 90, 10],
  ]);
  expect(linesOf(upright)[0]!.extend).toBeUndefined();
  expect(texts(upright)[1]).toEqual(['0.5', 64, 10]);
  expect(
    channelOf(
      [
        [20, 60],
        [100, 20],
        [100, 20],
      ],
      'right',
    ),
  ).toEqual([
    {
      line: [
        [20, 60],
        [100, 20],
      ],
      extend: 'right',
      color,
    },
  ]);
});

test('a fan goes through the levels at the time of the second point, to its side', () => {
  const fan = (x0: number, x1: number) =>
    fibonacciFan.shapes({
      ...pane,
      points: [
        [x0, 90],
        [x1, 10],
      ],
      prices: [110, 190],
      bars: [1, 2],
      inputs: { color, levels: '0.25 0.5' },
    });
  const shapes = fan(20, 120);
  expect(shapes).toEqual([
    {
      line: [
        [20, 90],
        [120, 10],
      ],
      color,
      dashed: true,
    },
    {
      line: [
        [20, 90],
        [120, 30],
      ],
      extend: 'right',
      color,
    },
    { text: '0.25', at: [124, 21], color },
    {
      line: [
        [20, 90],
        [120, 50],
      ],
      extend: 'right',
      color,
    },
    { text: '0.5', at: [124, 41], color },
  ]);
  expect(linesOf(fan(120, 20))[1]!.extend).toBe('left');
  expect(fan(20, 20)).toHaveLength(1);
});

const curveOf = (...points: readonly [Px, Px, Px]) =>
  placesOf(
    curve.shapes({ ...pane, points, prices: [0, 0, 0], bars: [1, 2, 3], inputs: { color, width: 3, style: 'dashed' } }),
  );

test('a curve goes from the first point through the third one to the second one, without corners', () => {
  const lines = curveOf([20, 80], [220, 60], [100, 10]);
  const corners = [...lines.map(([from]) => from), lines.at(-1)![1]];
  expect([corners[0], corners[(corners.length - 1) / 2], corners.at(-1)]).toEqual([
    [20, 80],
    [100, 10],
    [220, 60],
  ]);
  for (const [i, [, end]] of lines.entries()) {
    expect(lines[i + 1]?.[0] ?? end).toEqual(end);
  }
  // The middle of each part, beside the curve there.
  const exact = (t: number): Px => [20 + 200 * t - 4 * t * (1 - t) * 20, 80 - 20 * t - 4 * t * (1 - t) * 60];
  for (const [i, [from, to]] of lines.entries()) {
    const [x, y] = exact((i + 0.5) / lines.length);
    expect(Math.hypot((from[0] + to[0]) / 2 - x, (from[1] + to[1]) / 2 - y)).toBeLessThanOrEqual(1 / 16);
  }
  expect(lines.length).toBeLessThan(40);
});

test('a curve that is not bent is one line, also while its middle is not set, and a huge one has an end', () => {
  const straight = [
    [
      [20, 80],
      [220, 60],
    ],
  ];
  expect(curveOf([20, 80], [220, 60], [120, 70])).toEqual(straight);
  expect(curveOf([20, 80], [220, 60], [220, 60])).toEqual(straight);
  // Above the second point, or beside it, it is set.
  expect(curveOf([20, 80], [220, 60], [220, 10]).length).toBeGreaterThan(2);
  expect(curveOf([20, 80], [220, 60], [100, 60]).length).toBeGreaterThan(2);
  expect(curveOf([0, 0], [100, 0], [50, 1e6])).toHaveLength(128);
  const [shape] = curve.shapes({
    ...pane,
    points: [
      [20, 80],
      [220, 60],
      [120, 70],
    ],
    prices: [0, 0, 0],
    bars: [1, 2, 3],
    inputs: { color, width: 3, style: 'dashed' },
  });
  expect(shape).toMatchObject({ color, width: 3, dashed: true });
});

test('each of them on a chart: drawn by hand, stored and seen again', () => {
  const tools = [fibonacciChannel, fibonacciFan, curve];
  const chart = new DrawingChart({ available: tools });
  for (const { id, points } of tools) {
    chart.pick(id);
    chart.click(300, 100);
    chart.click(400, 150);
    if (points === 3) {
      chart.click(350, 180);
    }
    expect(chart.api.now).toMatchObject({ tool: null, selected: chart.api.now.drawings[0]!.drawing.key });
    chart.api.select(null);
    chart.paint();
    expect(chart.lines.length).toBeGreaterThan(1);
    const next = new DrawingChart({ available: tools });
    next.host.kept.replace(JSON.parse(JSON.stringify(chart.saved)))();
    next.paint();
    expect([next.lines, next.texts]).toEqual([chart.lines, chart.texts]);
    chart.api.removeAll();
  }
});
