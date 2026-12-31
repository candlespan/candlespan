import { describe, expect, test } from 'vitest';
import { DrawList } from '../../../src/render/draw-list.ts';
import { drawnRects, drawnSegments, drawnStrips } from '../../helpers/drawn.ts';
import { numbers } from '../../helpers/numbers.ts';

const batches = (list: DrawList) => list.batches.map(({ shape, first, count }) => [shape, first, count]);

test('keeps the order of rectangles and lines', () => {
  const list = new DrawList();
  list.rect(0, 0, 10, 10, 1);
  list.segment(0, 0, 10, 10, 2, 0xff000002);
  list.rect(5, 5, 10, 10, 3);
  expect(batches(list)).toEqual([
    ['rect', 0, 1],
    ['line', 0, 1],
    ['rect', 1, 1],
  ]);
  expect(drawnRects(list).map((rect) => rect.color)).toEqual([1, 3]);
  expect(drawnSegments(list)).toEqual([{ from: [0, 0], to: [10, 10], width: 2, color: 0xff000002 }]);
});

test('neighbours of one kind and clip share a batch', () => {
  const list = new DrawList();
  list.clip(0, 0, 100, 50);
  list.rect(0, 0, 10, 10, 1);
  list.clip(0, 0, 100, 50);
  list.rect(10, 0, 10, 10, 2);
  list.clip(0, 50, 100, 50);
  list.clip(0, 60, 100, 40);
  list.rect(0, 60, 10, 10, 3);
  expect(batches(list)).toEqual([
    ['rect', 0, 2],
    ['rect', 2, 1],
  ]);
  expect(list.batches.map((batch) => batch.clip)).toEqual([
    { left: 0, top: 0, right: 100, bottom: 50 },
    { left: 0, top: 60, right: 100, bottom: 100 },
  ]);
});

test('segments of another color start a new batch, rectangles do not', () => {
  const list = new DrawList();
  for (const color of [1, 1, 2, 1]) {
    list.segment(0, 0, 10, 10, 2, color);
  }
  for (const color of [1, 2]) {
    list.rect(0, 0, 10, 10, color);
  }
  expect(batches(list)).toEqual([
    ['line', 0, 2],
    ['line', 2, 1],
    ['line', 3, 1],
    ['rect', 0, 2],
  ]);
});

test('clear forgets shapes, batches and the clip', () => {
  const list = new DrawList();
  list.clip(0, 0, 5, 5);
  list.rect(0, 0, 10, 10, 1);
  list.segment(0, 0, 5, 5, 1, 1);
  list.clear();
  expect([list.batches, drawnRects(list), drawnSegments(list)]).toEqual([[], [], []]);
  list.rect(0, 0, 10, 10, 1);
  expect(drawnRects(list)).toEqual([{ x: 0, y: 0, w: 10, h: 10, color: 1 }]);
});

test('more segments than the first buffer holds', () => {
  const list = new DrawList();
  // A color that is a NaN when it is read as float32 must keep its bits.
  for (let i = 0; i < 3000; i++) {
    list.segment(i, 0, i + 1, 1, 2, 0xffaaaa00 + (i % 256));
  }
  const segments = drawnSegments(list);
  expect(segments).toHaveLength(3000);
  expect(segments[2999]).toEqual({ from: [2999, 0], to: [3000, 1], width: 2, color: 0xffaaaa00 + (2999 % 256) });
  expect(segments[0]!.color).toBe(0xffaaaa00);
});

test.each([
  ['left', [20, 0, 80, 100], { x: 20, y: 0, w: 80, h: 100 }],
  ['top', [0, 20, 100, 80], { x: 0, y: 20, w: 100, h: 80 }],
  ['right', [0, 0, 80, 100], { x: 0, y: 0, w: 80, h: 100 }],
  ['bottom', [0, 0, 100, 80], { x: 0, y: 0, w: 100, h: 80 }],
] as [string, [number, number, number, number], object][])(
  'a clip that differs only on the %s counts',
  (_side, clip, drawn) => {
    const list = new DrawList();
    list.clip(0, 0, 100, 100);
    list.clip(...clip);
    list.rect(0, 0, 100, 100, 1);
    expect(drawnRects(list)).toEqual([{ ...drawn, color: 1 }]);
  },
);

describe('rectangles', () => {
  test('are cut at the clip', () => {
    const list = new DrawList();
    list.clip(10, 20, 100, 50);
    list.rect(0, 0, 50, 30, 1);
    list.rect(-1e300, 40, 2e300, 5, 2);
    list.rect(0, 0, 10, 100, 3); // ends where the clip starts
    list.rect(200, 30, 10, 10, 4);
    list.rect(10, 0, 100, 20, 5); // the same above it
    list.rect(10, 200, 10, 10, 6);
    expect(drawnRects(list)).toEqual([
      { x: 10, y: 20, w: 40, h: 10, color: 1 },
      { x: 10, y: 40, w: 100, h: 5, color: 2 },
    ]);
  });

  test.each([NaN, Infinity, -Infinity])('with %d are left out', (bad) => {
    const list = new DrawList();
    list.clip(0, 0, 100, 100);
    for (let i = 0; i < 4; i++) {
      const [x, y, w, h] = [1, 2, 3, 4].map((value, at) => (at === i ? bad : value));
      list.rect(x!, y!, w!, h!, 1);
    }
    expect(list.batches).toEqual([]);
  });
});

describe('segments', () => {
  test('far outside are cut close to the clip and stay on their line', () => {
    const list = new DrawList();
    list.clip(0, 0, 100, 100);
    // float32 is 64 apart at 1e9, so uncut ends would move the line.
    list.segment(50 - 1e9, 50 - 1e9, 50 + 1e9, 50 + 1e9, 2, 1);
    list.segment(30, 50, 30, -1e9, 2, 1);
    const [diagonal, vertical] = drawnSegments(list);
    for (const [x, y] of [diagonal!.from, diagonal!.to]) {
      expect(x).toBeCloseTo(y!, 3);
      // Beyond the clip by more than half the width, so the round end is not seen.
      expect(Math.abs(x! - 50)).toBeGreaterThan(51);
      expect(Math.abs(x! - 50)).toBeLessThan(60);
    }
    expect(vertical).toMatchObject({ from: [30, 50], to: [30, -2] });
  });

  test('are kept while any part of their width can be seen', () => {
    const list = new DrawList();
    list.clip(0, 0, 100, 100);
    list.segment(0, -4, 100, -4, 10, 1);
    list.segment(0, -20, 100, -20, 10, 2);
    list.segment(120, 0, 120, 100, 10, 3);
    list.segment(-50, 100, 0, 200, 10, 4); // its box touches the clip, the line does not
    expect(drawnSegments(list).map((segment) => segment.color)).toEqual([1]);
  });

  test.each([NaN, Infinity, -Infinity, 1e300, -1e300, 1.7e308])('with %d are left out', (bad) => {
    const list = new DrawList();
    list.clip(0, 0, 100, 100);
    for (let i = 0; i < 4; i++) {
      const [x0, y0, x1, y1] = [1, 2, 3, 4].map((value, at) => (at === i ? bad : value));
      list.segment(x0!, y0!, x1!, y1!, 2, 1);
    }
    list.segment(-bad, 0, bad, 0, 2, 1);
    expect(list.batches).toEqual([]);
  });

  test('of no width are left out, an absurd width stays a number the shader can use', () => {
    const list = new DrawList();
    for (const width of [0, -1, NaN, Infinity, 1e300]) {
      list.segment(0, 0, 10, 10, width, 1);
    }
    const widths = drawnSegments(list).map((segment) => segment.width);
    expect(widths).toHaveLength(2);
    for (const width of widths) {
      expect(width).toBeLessThan(1e5);
    }
  });

  test('a point is a dot', () => {
    const list = new DrawList();
    list.clip(0, 0, 100, 100);
    list.segment(5, 5, 5, 5, 4, 1);
    expect(drawnSegments(list)).toMatchObject([{ from: [5, 5], to: [5, 5] }]);
  });
});

describe('strips', () => {
  type Edges = [x: number, one: number, other: number];
  const inClip = (width = 100) => {
    const list = new DrawList();
    list.clip(0, 0, width, 100);
    return list;
  };
  /** What is left of one strip in a clip of 100 x 100. */
  const pieces = (from: Edges, to: Edges) => {
    const list = inClip();
    list.strip(...from, ...to, 1);
    return drawnStrips(list).map(({ from, to }) => [from, to]);
  };

  test('inside of the clip stay as they are, in both directions', () => {
    const list = inClip();
    list.strip(10, 20, 60, 30, 40, 80, 0xff000001);
    list.strip(30, 40, 80, 10, 20, 60, 0xff000002, -0.5, 2);
    list.strip(0, 0, 100, 100, 100, 0, 3); // along the edges of the clip, and across
    expect(drawnStrips(list)).toEqual([
      { from: [10, 20, 60], to: [30, 40, 80], color: 0xff000001, fade: [0, 1] },
      { from: [30, 40, 80], to: [10, 20, 60], color: 0xff000002, fade: [-0.5, 2] },
      { from: [0, 0, 100], to: [50, 50, 50], color: 3, fade: [0, 1] },
      { from: [50, 50, 50], to: [100, 100, 0], color: 3, fade: [0, 1] },
    ]);
  });

  test('with edges that cross are cut where they meet', () => {
    expect(pieces([0, 20, 80], [100, 80, 20])).toEqual([
      [
        [0, 20, 80],
        [50, 50, 50],
      ],
      [
        [50, 50, 50],
        [100, 80, 20],
      ],
    ]);
  });

  test('are cut at the sides of the clip, in both directions', () => {
    expect(pieces([-50, 10, 90], [150, 50, 90])).toEqual([
      [
        [0, 20, 90],
        [100, 40, 90],
      ],
    ]);
    expect(pieces([150, 50, 90], [-50, 10, 90])).toEqual([
      [
        [100, 40, 90],
        [0, 20, 90],
      ],
    ]);
  });

  test('an edge that leaves the pane keeps its slope inside, whichever it is', () => {
    const cut = [
      [
        [0, 0, 50],
        [30, 0, 50],
      ],
      [
        [30, 0, 50],
        [45, 50, 50],
      ],
      [
        [45, 50, 50],
        [60, 100, 50],
      ],
      [
        [60, 100, 50],
        [90, 100, 50],
      ],
    ];
    expect(pieces([0, -100, 50], [90, 200, 50])).toEqual(cut);
    expect(pieces([0, 50, -100], [90, 50, 200])).toEqual(
      cut.map((ends) => ends.map(([x, one, other]) => [x, other, one])),
    );
  });

  test('with a point 1e9 px away get small numbers, and the edge is where it belongs', () => {
    const cut = pieces([0, -1e9, 50], [100, 1e9, 50]);
    for (const number of cut.flat(2)) {
      expect(number >= 0 && number <= 100).toBe(true);
    }
    expect(cut[0]![0]).toEqual([0, 0, 50]);
    expect(cut[0]![1]![0]).toBeCloseTo(50, 4);
    expect(cut.at(-1)![1]).toEqual([100, 100, 50]);
  });

  test.each<[string, Edges, Edges]>([
    ['above', [0, -10, -5], [100, -20, -1]],
    ['below', [0, 110, 105], [100, 120, 101]],
    ['on the left', [-50, 0, 50], [0, 0, 50]],
    ['on the right', [100, 0, 50], [150, 0, 50]],
    ['without a height', [0, 50, 50], [100, 60, 60]],
    ['without a width', [5, 0, 50], [5, 0, 50]],
  ])('nothing for what cannot be seen: %s', (_where, from, to) => {
    expect(pieces(from, to)).toEqual([]);
  });

  test.each([NaN, Infinity, -Infinity, 1e300, -1e300, 1.7e308])('with %d are left out', (bad) => {
    const list = inClip();
    for (let i = 0; i < 6; i++) {
      const [x0, one0, other0, x1, one1, other1] = [1, 2, 3, 4, 5, 6].map((value, at) => (at === i ? bad : value));
      list.strip(x0!, one0!, other0!, x1!, one1!, other1!, 1);
    }
    list.strip(-bad, 0, 50, bad, 0, 50, 1);
    expect(list.batches).toEqual([]);
  });

  test('share a batch whatever their color, a rectangle between them starts a new one', () => {
    const list = inClip();
    list.strip(0, 0, 10, 10, 0, 10, 1);
    list.strip(10, 0, 10, 20, 0, 10, 2);
    list.rect(0, 0, 10, 10, 3);
    list.strip(20, 0, 10, 30, 0, 10, 1);
    expect(batches(list)).toEqual([
      ['strip', 0, 2],
      ['rect', 0, 1],
      ['strip', 2, 1],
    ]);
  });

  test.each([1e6, 1e14])('neighbours have the same numbers at their edge, also with points %d px away', (far) => {
    const list = inClip(3000);
    const random = numbers(7);
    const one = Array.from({ length: 300 }, (_, i) => random(0, 1e6) / 1e4 + (i % 5 ? 0 : random(0, 1) ? far : -far));
    const x = (i: number) => i * 7.3 * 1.1;
    for (let i = 1; i < 300; i++) {
      list.strip(x(i - 1), one[i - 1]!, 50, x(i), one[i]!, 50, 1);
    }
    const strips = drawnStrips(list);
    // At least the ways out of the pane and back, and the crossings.
    expect(strips.length).toBeGreaterThan(400);
    for (let i = 1; i < strips.length; i++) {
      expect(strips[i]!.from).toEqual(strips[i - 1]!.to);
    }
    expect([strips[0]!.from[0], strips.at(-1)!.to[0]]).toEqual([0, Math.fround(x(299))]);
  });

  test('are forgotten by clear', () => {
    const list = inClip();
    list.strip(0, 0, 10, 10, 0, 10, 1);
    list.clear();
    expect([list.batches, drawnStrips(list)]).toEqual([[], []]);
  });

  test('more than the first buffer holds, with a color that is a NaN as a float', () => {
    const list = new DrawList();
    for (let i = 0; i < 3000; i++) {
      list.strip(i, 0, 5, i + 1, 1, 6, 0xffaaaa00 + (i % 256));
    }
    const strips = drawnStrips(list);
    expect(strips).toHaveLength(3000);
    expect(strips[2999]).toEqual({
      from: [2999, 0, 5],
      to: [3000, 1, 6],
      color: 0xffaaaa00 + (2999 % 256),
      fade: [0, 1],
    });
    expect(strips[0]!.color).toBe(0xffaaaa00);
  });
});
