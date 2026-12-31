import { expect, test } from 'vitest';
import {
  arrow,
  callout,
  fibonacciExtension,
  horizontalRay,
  path,
  pitchfork,
  triangle,
  type Px,
  type Shape,
} from '../../../src/drawings.ts';
import { timeOf } from '../../../src/drawings/tools/define.ts';
import { pane, texts } from '../../helpers/drawings/pane.ts';

const color = '#8b5cf6';
const look = { color, width: 2, style: 'solid' } as const;
const drawn = { color, width: 2, dashed: false };
const linesOf = (shapes: readonly Shape[]) => shapes.flatMap((shape) => ('line' in shape ? [shape] : []));

test('a horizontal ray goes from its point to the right edge, where its price stands', () => {
  const at = (x: number, text = '') =>
    horizontalRay.shapes({ ...pane, points: [[x, 40]], prices: [160], bars: [7], inputs: { ...look, text } });
  expect(at(120)).toEqual([
    {
      line: [
        [120, 40],
        [121, 40],
      ],
      extend: 'right',
      ...drawn,
    },
    { text: '160.0', at: [294, 29], align: 'right', color },
  ]);
  expect(texts(at(120, 'Support'))).toEqual([['Support 160.0', 294, 29]]);
  // Its price would stand at a line that nobody sees.
  expect([texts(at(299)).length, texts(at(300))]).toEqual([1, []]);
});

test('an arrow is a line with a head at its end, and a text on it', () => {
  const at = (points: readonly [Px, Px], text = '') =>
    arrow.shapes({ ...pane, points, prices: [110, 190], bars: [4, 28], inputs: { ...look, style: 'dashed', text } });
  for (const [from, to] of [
    [
      [10, 90],
      [50, 10],
    ],
    [
      [50, 10],
      [10, 90],
    ],
    [
      [50, 90],
      [50, 10],
    ],
    [
      [50, 10],
      [90, 10],
    ],
  ] as const) {
    const [line, ...head] = linesOf(at([from, to]));
    expect(line).toEqual({ line: [from, to], ...drawn, dashed: true });
    expect(head.map((each) => [each.line[1], Boolean(each.dashed)])).toEqual([
      [to, false],
      [to, false],
    ]);
    const [one, other] = head.map(({ line: [start] }) => start);
    const back = Math.hypot(from[0] - to[0], from[1] - to[1]);
    for (const [x, y] of [one!, other!]) {
      expect(Math.hypot(x - to[0], y - to[1])).toBeCloseTo(12);
      // Both lie behind the tip.
      expect(((x - to[0]) * (from[0] - to[0]) + (y - to[1]) * (from[1] - to[1])) / back).toBeGreaterThan(8);
    }
    // One on each side of the line, equally far.
    expect(Math.hypot(one![0] - other![0], one![1] - other![1])).toBeCloseTo(12);
  }
  // Without a direction there is no head.
  expect(
    at([
      [10, 90],
      [10, 90],
    ]),
  ).toHaveLength(1);
  expect(
    texts(
      at(
        [
          [10, 90],
          [50, 10],
        ],
        'Buy',
      ),
    ),
  ).toEqual([['Buy', 30, 50]]);
});

test('a triangle has its points at its corners', () => {
  const points = [
    [10, 90],
    [50, 10],
    [80, 60],
  ] as const;
  expect(triangle.shapes({ ...pane, points, prices: [110, 190, 140], bars: [1, 2, 3], inputs: { color } })).toEqual([
    { fill: points, color },
  ]);
});

test('the words of a callout stand on the side away from its place', () => {
  const at = (words: Px, text = 'News') =>
    callout.shapes({
      ...pane,
      points: [[100, 50], words],
      prices: [150, 190],
      bars: [1, 2],
      inputs: { color, text, size: '18' },
    });
  expect(at([140, 10])).toEqual([
    {
      line: [
        [100, 50],
        [140, 10],
      ],
      color,
    },
    { text: 'News', at: [148, 10], align: 'left', color, size: 18 },
  ]);
  expect(at([60, 10])[1]).toEqual({ text: 'News', at: [52, 10], align: 'right', color, size: 18 });
  // Without words there is still something to press.
  expect(texts(at([140, 10], ''))[0]![0]).toBe('…');
  expect([callout.opensForm, callout.inputs.size.default]).toEqual([true, '14']);
});

test('an extension counts from the third point on, in the direction of the move', () => {
  const { levels, extend } = fibonacciExtension.inputs;
  expect([levels.default, extend.default]).toEqual(['0 0.618 1 1.272 1.618 2.618', 'right']);
  const at = (
    prices: readonly [number, number, number],
    extend: 'none' | 'right' | 'both' = 'right',
    xs = [10, 50, 80],
    levels = '1.618',
  ) =>
    fibonacciExtension.shapes({
      ...pane,
      points: [
        [xs[0]!, pane.y(prices[0])],
        [xs[1]!, pane.y(prices[1])],
        [xs[2]!, pane.y(prices[2])],
      ],
      prices,
      bars: [1, 2, 3],
      inputs: { color, extend, levels },
    });
  const near = (value: number) => expect.closeTo(value, 6);
  expect(at([100, 110, 105])).toEqual([
    {
      line: [
        [10, 100],
        [50, 90],
      ],
      color,
      dashed: true,
    },
    {
      line: [
        [50, 90],
        [80, 95],
      ],
      color,
      dashed: true,
    },
    {
      line: [
        [80, near(78.82)],
        [120, near(78.82)],
      ],
      extend: 'right',
      color,
    },
    { text: '1.618 (121.2)', at: [84, near(69.82)], color },
  ]);
  // Down, and from right to left: as wide as the move, and to the right.
  const [, , level, words] = at([110, 100, 105], 'none', [50, 10, 20], '1');
  expect(level).toEqual({
    line: [
      [20, 105],
      [60, 105],
    ],
    extend: undefined,
    color,
  });
  expect(words).toMatchObject({ text: '1 (95.0)' });
  expect(texts(at([100, 110, 105], 'both'))[0]![1]).toBe(4);
  // Its levels have left the picture, and so have their labels, but for those that go on into it.
  const placeOf = (extend: 'none' | 'right', start: number) =>
    texts(at([100, 110, 105], extend, [-300, -200, start]))[0]?.[1];
  expect([placeOf('none', -101), placeOf('right', -101), placeOf('none', -100)]).toEqual([undefined, 4, 4]);
  // A move in one bar has no width, but its levels can still go on.
  expect(linesOf(at([100, 110, 105], 'right', [50, 50, 80]))[2]!.line.map(([x]) => x)).toEqual([80, 81]);
});

test('a pitchfork goes from its first point through the middle of the others, and beside it through each of them', () => {
  const at = (points: readonly [Px, Px, Px]) =>
    linesOf(pitchfork.shapes({ ...pane, points, prices: [110, 190, 150], bars: [1, 2, 3], inputs: look }));
  expect(
    at([
      [10, 90],
      [50, 10],
      [70, 50],
    ]),
  ).toEqual([
    {
      line: [
        [50, 10],
        [70, 50],
      ],
      ...drawn,
    },
    {
      line: [
        [10, 90],
        [60, 30],
      ],
      extend: 'right',
      ...drawn,
    },
    {
      line: [
        [50, 10],
        [100, -50],
      ],
      extend: 'right',
      ...drawn,
    },
    {
      line: [
        [70, 50],
        [120, -10],
      ],
      extend: 'right',
      ...drawn,
    },
  ]);
  const left = at([
    [90, 90],
    [50, 10],
    [30, 50],
  ]);
  expect(left.slice(1).map(({ extend }) => extend)).toEqual(['left', 'left', 'left']);
  // Nothing goes on straight up or down by itself, so it ends at the edge, or where it is beyond it.
  const ends = (points: readonly [Px, Px, Px]) =>
    at(points)
      .slice(1)
      .map(({ line, extend }) => [line, extend]);
  expect(
    ends([
      [50, 90],
      [30, 40],
      [70, 60],
    ]),
  ).toEqual([
    [
      [
        [50, 90],
        [50, 0],
      ],
      undefined,
    ],
    [
      [
        [30, 40],
        [30, 0],
      ],
      undefined,
    ],
    [
      [
        [70, 60],
        [70, 0],
      ],
      undefined,
    ],
  ]);
  expect(
    ends([
      [50, 10],
      [30, 40],
      [70, 160],
    ]).map(([line]) => line),
  ).toEqual([
    [
      [50, 10],
      [50, 100],
    ],
    [
      [30, 40],
      [30, 100],
    ],
    [
      [70, 160],
      [70, 160],
    ],
  ]);
  // Without a direction: only what joins its points.
  expect(
    at([
      [50, 50],
      [30, 40],
      [70, 60],
    ]),
  ).toEqual([
    {
      line: [
        [30, 40],
        [70, 60],
      ],
      ...drawn,
    },
  ]);
  expect(pitchfork.endless).toBe(true);
});

test('a path joins its points, from 2 to 100 of them', () => {
  const at = (...points: [Px, Px, ...Px[]]) =>
    path.shapes({ ...pane, points, prices: [110, 120], bars: [1, 2], inputs: { ...look, style: 'dashed' } });
  const joined = { ...drawn, dashed: true };
  const [a, b, c]: Px[] = [
    [10, 20],
    [60, 80],
    [90, 30],
  ];
  expect(at(a!, b!)).toEqual([{ line: [a, b], ...joined }]);
  expect(at(a!, b!, c!)).toEqual([
    { line: [a, b], ...joined },
    { line: [b, c], ...joined },
  ]);
  const solid = { ...look, style: 'solid' } as const;
  expect(path.shapes({ ...pane, points: [a!, b!], prices: [110, 120], bars: [1, 2], inputs: solid })).toEqual([
    { line: [a, b], ...joined, dashed: false },
  ]);
  expect([path.points, path.maxPoints, path.id, timeOf(path)]).toEqual([2, 100, 'path', 'slope']);
});

test('which of them stay without the bars of their points', () => {
  const tools = [horizontalRay, fibonacciExtension, arrow, triangle, callout, pitchfork];
  expect(tools.map((tool) => `${tool.id} ${timeOf(tool)}`)).toEqual([
    'horizontal-ray ends',
    'fibonacci-extension ends',
    'arrow slope',
    'triangle slope',
    'callout slope',
    'pitchfork slope',
  ]);
});
