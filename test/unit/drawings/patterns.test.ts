import { expect, test } from 'vitest';
import { xabcd, headAndShoulders, elliottImpulse, elliottCorrection, type Px } from '../../../src/drawings.ts';
import type { AnyTool } from '../../../src/drawings/tools/define.ts';
import { pane, texts } from '../../helpers/drawings/pane.ts';

const color = '#123456';
const points = [
  [0, 90],
  [20, 20],
  [40, 70],
  [60, 10],
  [100, 55],
  [120, 30],
  [140, 80],
] as const;
const prices = [100, 150, 120, 140, 110, 130, 100];

function draw(tool: AnyTool, count = tool.points, places: readonly Px[] = points, values = prices) {
  const bars = Array.from({ length: tool.points }, (_, i) => Math.min(i, count - 1));
  return tool.shapes({
    ...pane,
    bars,
    points: bars.map((i) => places[i]!),
    prices: bars.map((i) => values[i]!),
    inputs: { color, width: 4, style: 'solid' },
    text: (word: string) => '!' + word,
  });
}

test('XABCD measures prices and puts ratios halfway along the dashed lines on screen', () => {
  const shapes = draw(xabcd);
  const [x, a, b, c, d] = points;
  expect(shapes.filter((s) => 'fill' in s)).toEqual(
    [
      [x, a, b],
      [b, c, d],
    ].map((fill) => ({ fill, color, opacity: 0.1, outline: false })),
  );
  expect(shapes.filter((s) => 'line' in s && s.dashed)).toEqual(
    [
      [x, b],
      [a, c],
      [b, d],
      [x, d],
    ].map((line) => ({ line, color, width: 1, dashed: true })),
  );
  expect(texts(shapes).filter(([word]) => word.includes('.'))).toEqual([
    ['0.600', 20, 80],
    ['0.667', 40, 15],
    ['1.500', 70, 62.5],
    ['0.800', 50, 72.5],
  ]);
  const flat = draw(xabcd, 5, points, [150, 150, 120, 140, 110]);
  expect(
    texts(flat)
      .map(([word]) => word)
      .filter((word) => word.length > 1),
  ).toEqual(['0.667', '1.500']);
});

test('the neckline passes through both lows and stops at the outer bars', () => {
  const neck = (places: readonly Px[], count = 7) =>
    draw(headAndShoulders, count, places).flatMap((s) => ('line' in s && s.dashed ? [s.line] : []));
  expect(neck(points)).toEqual([
    [
      [0, 80],
      [140, 45],
    ],
  ]);
  expect(neck(points, 4)).toEqual([]);
  expect(neck(points, 5)).toEqual([
    [
      [0, 80],
      [100, 55],
    ],
  ]);
  expect(neck(points.map((p, i) => (i === 4 ? [40, 55] : p)))).toEqual([]);
});

for (const [tool, labels] of [
  [xabcd, ['X', 'A', 'B', 'C', 'D']],
  [headAndShoulders, ['', '!Left shoulder', '', '!Head', '', '!Right shoulder', '']],
  [elliottImpulse, ['', '1', '2', '3', '4', '5']],
  [elliottCorrection, ['', 'A', 'B', 'C']],
] as const) {
  test(tool.name + ' joins and labels only the points set so far, either way up', () => {
    expect(tool.points).toBe(labels.length);
    for (const sign of [1, -1]) {
      const places = points.map(([x, y]): Px => [x, y * sign]);
      for (let count = 2; count <= tool.points; count++) {
        const shapes = draw(tool, count, places);
        JSON.stringify(shapes, (_, value: unknown) => {
          if (typeof value === 'number') {
            expect(Number.isFinite(value)).toBe(true);
          }
          return value;
        });
        expect(shapes.filter((s) => 'line' in s && !s.dashed)).toEqual(
          places.slice(1, count).map((end, i) => ({ line: [places[i], end], color, width: 4, dashed: false })),
        );
        expect(shapes.filter((s) => 'text' in s && !s.text.includes('.'))).toEqual(
          labels.slice(0, count).flatMap((text, i) => {
            const [x, y] = places[i]!;
            return text ? [{ text, at: [x, y + sign * (i % 2 ? -13 : 13)], align: 'center', color }] : [];
          }),
        );
        if (tool === xabcd) {
          const ratios = [0, 0, 0, 1, 2, 4][count];
          expect(shapes.filter((s) => 'line' in s && s.dashed)).toHaveLength(ratios!);
          expect(texts(shapes).filter(([word]) => word.includes('.'))).toHaveLength(ratios!);
        }
      }
    }
  });
}

test('a vertical or horizontal leg counts, but a copy of the last point adds nothing', () => {
  const shapes = xabcd.shapes({
    ...pane,
    points: [
      [10, 60],
      [10, 20],
      [30, 20],
      [30, 20],
      [30, 20],
    ],
    prices: [100, 140, 140, 140, 140],
    bars: [1, 1, 3, 3, 3],
    inputs: { color, width: 5, style: 'dashed' },
  });
  expect(shapes.filter((s) => 'line' in s)).toEqual([
    {
      line: [
        [10, 60],
        [10, 20],
      ],
      color,
      width: 5,
      dashed: true,
    },
    {
      line: [
        [10, 20],
        [30, 20],
      ],
      color,
      width: 5,
      dashed: true,
    },
    {
      line: [
        [10, 60],
        [30, 20],
      ],
      color,
      width: 1,
      dashed: true,
    },
  ]);
  expect(texts(shapes)).toEqual([
    ['X', 10, 73],
    ['A', 10, 7],
    ['B', 30, 33],
    ['0.000', 20, 40],
  ]);
  expect(
    texts(
      draw(xabcd, 2, [
        [10, 60],
        [10, 60],
      ]),
    ),
  ).toEqual([['X', 10, 73]]);
});
