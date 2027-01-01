import { expect, test } from 'vitest';
import { channel } from '../../../src/drawings/tools/channel.ts';
import { fibonacci } from '../../../src/drawings/tools/fibonacci.ts';
import { horizontalLine } from '../../../src/drawings/tools/horizontal-line.ts';
import { measure } from '../../../src/drawings/tools/measure.ts';
import { rectangle } from '../../../src/drawings/tools/rectangle.ts';
import { text } from '../../../src/drawings/tools/text.ts';
import { ray, trendLine } from '../../../src/drawings/tools/trend-line.ts';
import { verticalLine } from '../../../src/drawings/tools/vertical-line.ts';
import { checkInputs, type Px } from '../../../src/drawings/tools/define.ts';
import { pane, texts } from '../../helpers/drawings/pane.ts';

const color = '#8b5cf6';
const points = [
  [10, 90],
  [50, 10],
] as const;
const two = { ...pane, points, prices: [110, 190], bars: [4, 28] } as const;

test('a trend line: one line between its points, and what extends it is handed on', () => {
  const inputs = { color, width: 2, style: 'solid', extend: 'none', text: '' } as const;
  const line = { line: points, extend: undefined, color, width: 2, dashed: false };
  expect(trendLine.shapes({ ...two, inputs })).toEqual([line]);
  expect(trendLine.shapes({ ...two, inputs: { ...inputs, style: 'dashed' } })).toEqual([{ ...line, dashed: true }]);
  for (const extend of ['right', 'both'] as const) {
    expect(trendLine.shapes({ ...two, inputs: { ...inputs, extend } })).toEqual([{ ...line, extend }]);
  }
  expect([trendLine.inputs.extend.default, ray.inputs.extend.default]).toEqual(['none', 'right']);
});

test('a horizontal line goes from one side to the other, with its price at the right end', () => {
  const shapes = horizontalLine.shapes({
    ...pane,
    points: [[120, 40]],
    prices: [160],
    bars: [7],
    inputs: { color, width: 2, style: 'solid', text: '' },
  });
  expect(shapes).toEqual([
    {
      line: [
        [0, 40],
        [300, 40],
      ],
      color,
      width: 2,
      dashed: false,
    },
    { text: '160.0', at: [294, 29], align: 'right', color },
  ]);
});

test('a rectangle has its points at two corners', () => {
  const inputs = { text: '', color, extend: 'none', middle: 'none' } as const;
  expect(rectangle.shapes({ ...two, inputs })).toEqual([
    {
      fill: [
        [10, 90],
        [50, 90],
        [50, 10],
        [10, 10],
      ],
      color,
    },
  ]);
});

test('the levels of Fibonacci count back from the end, by the price and not by the place', () => {
  const levels = fibonacci.inputs.levels.default;
  const inputs = { color, extend: 'none', levels } as const;
  const shapes = fibonacci.shapes({ ...two, inputs });
  expect(texts(shapes)).toEqual(
    [
      ['0 (190.0)', 14, 1],
      ['0.236 (171.1)', 14, 19.88],
      ['0.382 (159.4)', 14, 31.56],
      ['0.5 (150.0)', 14, 41],
      ['0.618 (140.6)', 14, 50.44],
      ['0.786 (127.1)', 14, 63.88],
      ['1 (110.0)', 14, 81],
    ].map(([text, x, y]) => [text, x, expect.closeTo(y as number, 6)]),
  );
  expect(shapes).toContainEqual({
    line: [
      [10, 50],
      [50, 50],
    ],
    extend: undefined,
    color,
  });
  // Also from right to left, and on a scale where the middle of the prices is not that of the picture.
  const back = fibonacci.shapes({
    ...two,
    points: [points[1], points[0]],
    y: (price) => 1000 / price,
    inputs: { color, extend: 'both', levels },
  });
  expect(back).toContainEqual({
    line: [
      [10, 1000 / 150],
      [50, 1000 / 150],
    ],
    extend: 'both',
    color,
  });
  expect(texts(back)[0]!.slice(1)).toEqual([4, 1000 / 190 - 9]);
});

test('the labels of Fibonacci go with its levels when they leave the picture, and stay where these are extended', () => {
  const placeOf = (extend: 'none' | 'right' | 'both', points: readonly [Px, Px]) =>
    texts(fibonacci.shapes({ ...two, points, inputs: { color, extend, levels: '1' } }))[0]?.[1];
  const places = (from: number, to: number) =>
    (['none', 'right', 'both'] as const).map((extend) =>
      placeOf(extend, [
        [from, 90],
        [to, 10],
      ]),
    );
  expect(places(-90, -1)).toEqual([undefined, 4, 4]);
  expect(places(0, -90)).toEqual([4, 4, 4]);
  // Right of the pane, where nobody sees them.
  expect(places(301, 390)).toEqual([305, 305, 4]);
});

test('own levels, with a point or a comma', () => {
  const shapes = fibonacci.shapes({ ...two, inputs: { color, extend: 'none', levels: ' 0,5  -0.272 1.618' } });
  expect(texts(shapes).map(([text]) => text)).toEqual(['0.5 (150.0)', '-0.272 (211.8)', '1.618 (60.6)']);
});

test('which texts are levels', () => {
  const wrong = (levels: string) => {
    try {
      return void checkInputs(fibonacci, { levels });
    } catch (error) {
      return (error as Error).message;
    }
  };
  expect([wrong('0 1'), wrong('0,5 .5 5.'), wrong(Array(20).fill('1').join(' '))]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  for (const levels of ['', '0; 1', '1e3', 'Infinity', Array(21).fill('1').join(' ')]) {
    expect(wrong(levels)).toContain('1 to 20 numbers between spaces');
  }
  expect(() => checkInputs(trendLine, { text: 'x'.repeat(101) })).toThrow('at most 100 characters');
});

test('a text stands on the line, in the middle of what is seen of it', () => {
  const at = (extend: 'none' | 'right' | 'both', points: readonly [Px, Px]) => {
    const [found] = texts(
      trendLine.shapes({ ...two, points, inputs: { color, width: 2, style: 'solid', extend, text: 'Support' } }),
    );
    return found!.slice(1);
  };
  expect(
    at('none', [
      [10, 90],
      [50, 10],
    ]),
  ).toEqual([30, 50]);
  expect(
    at('none', [
      [50, 10],
      [10, 90],
    ]),
  ).toEqual([30, 50]);
  expect(
    at('right', [
      [100, 50],
      [120, 50],
    ]),
  ).toEqual([200, 50]);
  expect(
    at('both', [
      [-400, 0],
      [-200, 20],
    ]),
  ).toEqual([150, 55]);
  expect(
    at('none', [
      [-100, 0],
      [100, 100],
    ]),
  ).toEqual([50, 75]);
  expect(
    at('none', [
      [70, 0],
      [70, 100],
    ]),
  ).toEqual([70, 50]);
  const shapes = horizontalLine.shapes({
    ...pane,
    points: [[120, 40]],
    prices: [160],
    bars: [7],
    inputs: { color, width: 2, style: 'solid', text: 'Support' },
  });
  expect(texts(shapes)).toEqual([['Support 160.0', 294, 29]]);
});

test('the words of a line go with it when it leaves the picture, and stay where it is extended', () => {
  const placeOf = (extend: 'none' | 'right' | 'both', [from, to]: readonly [number, number]) => {
    const points = [
      [from, 40],
      [to, 40],
    ] as const;
    const inputs = { color, width: 2, style: 'solid', extend, text: 'Support' } as const;
    return texts(trendLine.shapes({ ...two, points, inputs }))[0]?.[1];
  };
  const places = (points: readonly [number, number]) =>
    (['none', 'right', 'both'] as const).map((extend) => placeOf(extend, points));
  expect(places([-90, -1])).toEqual([undefined, 150, 150]);
  expect(places([-90, 0])).toEqual([0, 150, 150]);
  expect(places([301, 390])).toEqual([undefined, undefined, 150]);
  expect(places([390, 300])).toEqual([300, 300, 150]);
  // Nothing extends one that is upright.
  expect(places([-1, -1])).toEqual([undefined, undefined, undefined]);
  expect(places([301, 301])).toEqual([undefined, undefined, undefined]);
});

test('a vertical line goes from the top to the bottom, with its text beside it', () => {
  const one = { ...pane, points: [[120, 40]], prices: [160], bars: [7] } as const;
  const line = {
    line: [
      [120, 0],
      [120, 100],
    ],
    color,
    width: 2,
    dashed: false,
  };
  expect(verticalLine.shapes({ ...one, inputs: { color, width: 2, style: 'solid', text: '' } })).toEqual([line]);
  expect(verticalLine.shapes({ ...one, inputs: { color, width: 2, style: 'solid', text: 'News' } })).toEqual([
    line,
    { text: 'News', at: [127, 88], color },
  ]);
});

test('a channel: both lines go the same way, and its inside reaches as far as they do', () => {
  const inputs = { color, width: 2, style: 'solid', extend: 'none' } as const;
  const shapesOf = (points: readonly [Px, Px, Px], extend: 'none' | 'right' | 'both' = 'none') =>
    channel.shapes({ ...pane, points, prices: [110, 190, 150], bars: [0, 1, 2], inputs: { ...inputs, extend } });
  const look = { extend: undefined, color, width: 2, dashed: false };
  const inside = { color, opacity: 0.1, outline: false };
  // The third point is beside the end of the line, and can be anywhere else.
  for (const third of [
    [50, 40],
    [30, 80],
    [250, -360],
  ] as const) {
    expect(shapesOf([[10, 90], [50, 10], third])).toEqual([
      {
        fill: [
          [10, 90],
          [50, 10],
          [50, 40],
          [10, 120],
        ],
        ...inside,
      },
      {
        line: [
          [10, 90],
          [50, 10],
        ],
        ...look,
      },
      {
        line: [
          [10, 120],
          [50, 40],
        ],
        ...look,
      },
    ]);
  }
  // From right to left it still goes on to the right of the picture.
  const [fill] = shapesOf(
    [
      [50, 10],
      [10, 30],
      [10, 40],
    ],
    'right',
  );
  expect(fill).toEqual({
    fill: [
      [10, 30],
      [300, -115],
      [300, -105],
      [10, 40],
    ],
    ...inside,
  });
  expect(
    shapesOf(
      [
        [100, 50],
        [200, 50],
        [100, 60],
      ],
      'both',
    )[0],
  ).toEqual({
    fill: [
      [0, 50],
      [300, 50],
      [300, 60],
      [0, 60],
    ],
    ...inside,
  });
  // Two points in one bar: the line beside it is to the side.
  expect(
    shapesOf(
      [
        [50, 10],
        [50, 90],
        [80, 0],
      ],
      'both',
    ),
  ).toEqual([
    {
      fill: [
        [50, 10],
        [50, 90],
        [80, 90],
        [80, 10],
      ],
      ...inside,
    },
    {
      line: [
        [50, 10],
        [50, 90],
      ],
      ...look,
    },
    {
      line: [
        [80, 10],
        [80, 90],
      ],
      ...look,
    },
  ]);
});

test('measuring: the change, in percent where that means something, and the bars', () => {
  const written = (from: number, to: number, bars: readonly [number, number] = [4, 28]) =>
    texts(measure.shapes({ ...two, prices: [from, to], bars, inputs: { color } }))[0];
  expect(written(110, 190)).toEqual(['+80.0  (+72.73%)  Bars: 24', 30, -2]);
  expect(written(200, 190, [28, 4])![0]).toBe('-10.0  (-5.00%)  Bars: -24');
  // Oil was below 0 once.
  expect(written(-10, 5)![0]).toBe('+15.0  Bars: 24');
  // From 0 on there is no share either.
  expect(written(0, 5)![0]).toBe('+5.0  Bars: 24');
  expect(measure.shapes({ ...two, inputs: { color } })[0]).toEqual({
    fill: [
      [10, 90],
      [50, 90],
      [50, 10],
      [10, 10],
    ],
    color,
  });
  const down = measure.shapes({ ...two, points: [points[1], points[0]], inputs: { color } });
  expect(texts(down)[0]!.slice(1)).toEqual([30, 102]);
});

test('a text without words can still be seen', () => {
  const shapesOf = (words: string) =>
    text.shapes({ ...pane, points: [[120, 40]], prices: [160], bars: [7], inputs: { text: words, color, size: '18' } });
  expect(shapesOf('Breakout')).toEqual([{ text: 'Breakout', at: [120, 40], color, size: 18 }]);
  expect(shapesOf('')).toEqual([{ text: '…', at: [120, 40], color, size: 18 }]);
});
