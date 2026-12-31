import { describe, expect, test } from 'vitest';
import { DrawList } from '../../../src/render/draw-list.ts';
import { createPainter } from '../../../src/render/pane-painter.ts';
import { drawnRects, drawnSegments, drawnStrips } from '../../helpers/drawn.ts';

const GREEN = 0xff00ff00;

function pane(area: { top?: number; width?: number; height?: number; dpr?: number } = {}) {
  const list = new DrawList();
  const painter = createPainter(list, { top: 0, width: 100, height: 100, dpr: 1, ...area }, (css) => {
    if (css !== 'green') {
      throw new TypeError(`unreadable: ${css}`);
    }
    return GREEN;
  });
  return { list, painter };
}

describe('rectangles', () => {
  test('rectangles snap to device pixels', () => {
    const { list, painter } = pane({ dpr: 1.5 });
    painter.rect(1, 3, 5, 6, 'green'); // 1.5 to 9, 4.5 to 13.5
    painter.rect(10, 10, 0.1, 0.1, 'green');
    painter.rect(20, 20, 0, 5, 'green');
    expect(drawnRects(list)).toEqual([
      { x: 2, y: 5, w: 7, h: 9, color: GREEN },
      { x: 15, y: 15, w: 1, h: 1, color: GREEN },
    ]);
  });

  test('a thin rectangle at the lower edge of the pane stays visible, one that goes below it stays cut off', () => {
    for (const dpr of [0.5, 0.8, 1, 1.25, 2]) {
      for (const height of [99, 100, 100.5]) {
        const { list, painter } = pane({ top: 7, height, dpr });
        const bottom = Math.round((7 + height) * dpr);
        painter.rect(0, height - 0.01, 10, 0.01, 'green');
        painter.rect(0, height, 10, -0.01, 'green');
        painter.rect(0, height, 10, 0.01, 'green');
        painter.rect(0, height, 10, 20, 'green');
        expect(drawnRects(list).map(({ y, h }) => [y, h])).toEqual([
          [bottom - 1, 1],
          [bottom - 1, 1],
        ]);
      }
    }
  });

  test('neighbours share an edge at every pixel density', () => {
    for (const dpr of [1, 1.1, 1.25, 1.5, 2, 2.625, 3]) {
      const { list, painter } = pane({ dpr });
      for (let i = 0; i < 9; i++) {
        painter.rect(i * 7.3, 0, 7.3, 10, 'green');
      }
      const rects = drawnRects(list);
      for (let i = 1; i < 9; i++) {
        expect(rects[i]!.x).toBe(rects[i - 1]!.x + rects[i - 1]!.w);
      }
    }
  });

  test('a negative size reaches to the left and up', () => {
    const { list, painter } = pane();
    painter.rect(50, 60, -10, -20, 'green');
    expect(drawnRects(list)).toEqual([{ x: 40, y: 40, w: 10, h: 20, color: GREEN }]);
  });

  test('a rectangle that is not finite is left out', () => {
    const { list, painter } = pane();
    for (const bad of [NaN, Infinity, -Infinity]) {
      painter.rect(bad, 0, 10, 10, 'green');
      painter.rect(0, bad, 10, 10, 'green');
      painter.rect(0, 0, bad, 10, 'green');
      painter.rect(0, 0, 10, bad, 'green');
    }
    expect(list.batches).toEqual([]);
  });
});

describe('lines', () => {
  test('a line with a point that is not finite has a gap', () => {
    const { list, painter } = pane();
    painter.line([0, 0, 10, 10, 20, NaN, 30, 10, 40, 0], 2, 'green');
    expect(drawnSegments(list)).toEqual([
      { from: [0, 0], to: [10, 10], width: 2, color: GREEN },
      { from: [30, 10], to: [40, 0], width: 2, color: GREEN },
    ]);
  });

  test('are in CSS pixels from the top left of the pane', () => {
    const { list, painter } = pane({ top: 40, dpr: 2 });
    painter.line(new Float64Array([1, 2, 3.25, 4]), 1.5, 'green');
    expect(drawnSegments(list)).toEqual([{ from: [2, 84], to: [6.5, 88], width: 3, color: GREEN }]);
  });

  test('fewer than two points draw nothing', () => {
    const { list, painter } = pane();
    for (const points of [[], [1], [1, 1], [1, 1, 2]]) {
      painter.line(points, 2, 'green');
    }
    expect(list.batches).toEqual([]);
  });
});

describe('fill', () => {
  /** What is drawn of these two level lines, with a fade. */
  const faded = (full: number, none: number) => {
    const { list, painter } = pane({ top: 40, dpr: 2 });
    painter.fill([0, 0, 50, 0], [0, 50, 50, 50], 'green', 1, { full, none });
    return drawnStrips(list).map(({ fade }) => fade);
  };

  test('is in CSS pixels from the top left of the pane', () => {
    const { list, painter } = pane({ top: 40, dpr: 2 });
    painter.fill(new Float64Array([1, 2, 3.25, 4]), [1, 12, 3.25, 14], 'green');
    expect(drawnStrips(list)).toEqual([{ from: [2, 84, 104], to: [6.5, 88, 108], color: GREEN, fade: [0, 1] }]);
  });

  test('fade is 1 at `full` and 0 at `none`, either way round', () => {
    const down = faded(0, 50);
    const up = faded(50, 0);
    for (const [fades, full, none] of [
      [down, 80, 180],
      [up, 180, 80],
    ] as const) {
      expect(fades).toHaveLength(1);
      const [slope, start] = fades[0]!;
      expect(full * slope + start).toBeCloseTo(1, 5);
      expect(none * slope + start).toBeCloseTo(0, 5);
    }
    expect(down[0]![0]).toBeCloseTo(-0.01, 8);
    expect(down[0]![1]).toBeCloseTo(1.8, 6);
  });

  test('fade with an end that is not finite draws nothing, with equal ends it is no fade', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect([faded(bad, 10), faded(10, bad), faded(bad, bad)]).toEqual([[], [], []]);
    }
    expect(faded(10, 10)).toEqual([[0, 1]]);
    expect(faded(10, 10.0004)).toEqual([[0, 1]]);
    expect(faded(10, 10.001)).not.toEqual([[0, 1]]);
  });

  test('a point that is not finite leaves a gap, in either line', () => {
    const level = [0, 80, 10, 80, 20, 80, 30, 80, 40, 80];
    for (const bad of [NaN, Infinity, -Infinity]) {
      for (const at of [4, 5]) {
        const broken = [0, 10, 10, 10, 20, 10, 30, 10, 40, 10].map((value, i) => (i === at ? bad : value));
        for (const lines of [
          [broken, level],
          [level, broken],
        ] as const) {
          const { list, painter } = pane();
          painter.fill(...lines, 'green');
          expect(drawnStrips(list).map(({ from, to }) => [from[0], to[0]])).toEqual([
            [0, 10],
            [30, 40],
          ]);
        }
      }
    }
  });

  test('another number of points, and another x, throw with both numbers and draw nothing', () => {
    const { list, painter } = pane();
    expect(() => painter.fill([0, 0, 10, 0], [0, 5], 'green')).toThrow(
      new TypeError('fill: both lines need as many points, got 4 and 2 numbers'),
    );
    expect(() => painter.fill([0, 0, 10, 0], [0, 5, 11, 5], 'green')).toThrow(
      new TypeError('fill: both lines need the same x, got 10 and 11 at point 1'),
    );
    expect(() => painter.fill([0, 0, 10, 0, 20, 0], [0, 5, 10, 5, 19.98, 5], 'green')).toThrow('at point 2');
    expect(list.batches).toEqual([]);
    painter.fill([0, 0, 10, 0], [0, 5, 10.0000001, 5], 'green');
    expect(drawnStrips(list)).toHaveLength(1);
  });

  test('fewer than two points draw nothing', () => {
    const { list, painter } = pane();
    for (const points of [[], [1], [1, 1], [1, 1, 2]]) {
      painter.fill(points, [...points], 'green');
    }
    expect(list.batches).toEqual([]);
  });
});

test('everything is clipped to the pane, also when panes are drawn in turn', () => {
  const { list, painter } = pane({ top: 33, width: 61, height: 20, dpr: 1.5 });
  const other = createPainter(list, { top: 0, width: 61, height: 33, dpr: 1.5 }, () => GREEN);
  painter.rect(-10, -10, 1000, 1000, 'green');
  other.rect(-10, -10, 1000, 1000, 'green');
  painter.line([-10, 5, 100, 5], 2, 'green');
  other.fill([-10, -10, 100, -10], [-10, 100, 100, 100], 'green');
  const lower = { left: 0, top: 50, right: 92, bottom: 80 };
  const upper = { left: 0, top: 0, right: 92, bottom: 50 };
  expect(list.batches.map((batch) => batch.clip)).toEqual([lower, upper, lower, upper]);
  expect(drawnRects(list)).toMatchObject([
    { x: 0, y: 50, w: 92, h: 30 },
    { x: 0, y: 0, w: 92, h: 50 },
  ]);
  expect(drawnStrips(list)).toMatchObject([{ from: [0, 0, 50], to: [92, 0, 50] }]);
});

test('a color that cannot be read throws, also when nothing would be drawn', () => {
  const { list, painter } = pane();
  expect(() => painter.rect(0, 0, 10, 10, 'nope')).toThrow(TypeError);
  expect(() => painter.rect(NaN, 0, 10, 10, 'nope')).toThrow(TypeError);
  expect(() => painter.line([], 1, 'nope')).toThrow(TypeError);
  expect(() => painter.fill([], [1, 1], 'nope')).toThrow('unreadable: nope');
  expect(list.batches).toEqual([]);
});

test('opacity goes on top of the alpha of the color, and without it nothing changes', () => {
  const { list, painter } = pane();
  const full = pane();
  painter.rect(0, 0, 10, 10, 'green', 0.5);
  painter.rect(0, 0, 10, 10, 'green', 0);
  painter.rect(0, 0, 10, 10, 'green', 1);
  painter.line([0, 5, 10, 5], 1, 'green', 0.25);
  full.painter.rect(0, 0, 10, 10, 'green');
  const [half, none, one] = drawnRects(list).map((rect) => rect.color);
  expect([half, none, one]).toEqual([
    (GREEN & 0xffffff) + 0x80000000,
    GREEN & 0xffffff,
    drawnRects(full.list)[0]!.color,
  ]);
  expect(one).toBe(GREEN);
  expect(drawnSegments(list)[0]!.color).toBe((GREEN & 0xffffff) + 0x40000000);
});

test('the alpha of the color counts too', () => {
  const list = new DrawList();
  createPainter(list, { top: 0, width: 10, height: 10, dpr: 1 }, () => 0x80112233).rect(0, 0, 5, 5, 'x', 0.5);
  expect(drawnRects(list)[0]!.color).toBe(0x40112233);
});

test.each([-0.1, 1.1, NaN, Infinity, null, '0.5'])(
  'an opacity of %s throws like a color that cannot be read',
  (opacity) => {
    const { list, painter } = pane();
    const bad = opacity as number;
    expect(() => painter.rect(0, 0, 10, 10, 'green', bad)).toThrow(new TypeError(`Invalid opacity: ${opacity}`));
    expect(() => painter.line([0, 0, 10, 10], 1, 'green', bad)).toThrow(TypeError);
    expect(() => painter.fill([], [], 'green', bad)).toThrow(new TypeError(`Invalid opacity: ${opacity}`));
    expect(list.batches).toEqual([]);
  },
);

test('axisLabel hands over value, text and color', () => {
  const list = new DrawList();
  const labels: unknown[] = [];
  const painter = createPainter(
    list,
    { top: 40, width: 10, height: 10, dpr: 2 },
    () => GREEN,
    (...label) => labels.push(label),
  );
  painter.axisLabel(1.5, 'x', '#fff');
  painter.axisLabel(-2, 48 as unknown as string, 'red');
  expect(labels).toEqual([
    [1.5, 'x', '#fff'],
    [-2, '48', 'red'],
  ]);
  expect(list.batches).toEqual([]);
});

test('an axis label in a color that cannot be read throws, NaN and Infinity are left out', () => {
  const labels: unknown[] = [];
  const read = (css: string) => {
    if (css !== 'green') {
      throw new TypeError(`unreadable: ${css}`);
    }
    return GREEN;
  };
  const painter = createPainter(new DrawList(), { top: 0, width: 10, height: 10, dpr: 1 }, read, (...label) =>
    labels.push(label),
  );
  for (const value of [1, NaN]) {
    expect(() => painter.axisLabel(value, 'x', 'nope')).toThrow(new TypeError('unreadable: nope'));
  }
  for (const value of [NaN, Infinity, -Infinity]) {
    painter.axisLabel(value, 'x', 'green');
  }
  expect(labels).toEqual([]);
});
