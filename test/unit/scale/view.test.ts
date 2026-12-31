import { describe, expect, it } from 'vitest';
import {
  afterAppend,
  barAt,
  clampView,
  indexAtX,
  keepPlace,
  pan,
  visibleRange,
  xOfIndex,
  zoomAt,
} from '../../../src/scale/view.ts';
import { bar } from '../../helpers/bars.ts';

const v = { barWidth: 10, rightOffset: 0 };
const limits = { minBarWidth: 0.5, maxBarWidth: 100 };

describe('time axis', () => {
  it('maps between index and x', () => {
    expect(xOfIndex(v, 100, 50, 49)).toBe(95);
    expect(indexAtX(v, 100, 50, 95)).toBe(49);
  });

  it('reports the visible bars', () => {
    expect(visibleRange(v, 100, 50)).toEqual({ from: 40, to: 49 });
    expect(visibleRange(v, 100, 0)).toBeNull();
    expect(visibleRange(v, 100, 1)).toEqual({ from: 0, to: 0 });
    // partly visible bars on both edges count
    expect(visibleRange({ barWidth: 10, rightOffset: -0.2 }, 95, 50)).toEqual({ from: 40, to: 49 });
    expect(visibleRange({ barWidth: 10, rightOffset: 20 }, 100, 50)).toBeNull();
  });

  it('does not move the picture when older history is loaded', () => {
    const view = { barWidth: 7, rightOffset: -3 };
    expect(xOfIndex(view, 100, 1050, 1045)).toBe(xOfIndex(view, 100, 50, 45));
  });

  it('keeps the bar under the pointer while zooming', () => {
    expect(indexAtX(zoomAt(v, 100, 30, 1.7, limits), 100, 50, 30)).toBeCloseTo(indexAtX(v, 100, 50, 30), 10);
  });

  it('limits the bar width', () => {
    expect(zoomAt(v, 100, 30, 1000, limits).barWidth).toBe(100);
    expect(zoomAt(v, 100, 30, 0.0001, limits).barWidth).toBe(0.5);
    expect(zoomAt(v, 100, 30, 1000, { minBarWidth: 1, maxBarWidth: 12 }).barWidth).toBe(12);
  });

  it('pans to older bars', () => {
    expect(pan(v, 25).rightOffset).toBe(-2.5);
  });

  it('follows a new bar only while the last bar is visible', () => {
    expect(afterAppend({ barWidth: 10, rightOffset: 2 }, 1).rightOffset).toBe(2);
    expect(afterAppend({ barWidth: 10, rightOffset: -20 }, 3).rightOffset).toBe(-23);
    // more and less than half of the last bar is inside
    expect(afterAppend({ barWidth: 10, rightOffset: -0.4 }, 1).rightOffset).toBe(-0.4);
    expect(afterAppend({ barWidth: 10, rightOffset: -0.6 }, 1).rightOffset).toBe(-1.6);
  });

  it('keeps at least one bar visible', () => {
    expect(clampView({ barWidth: 10, rightOffset: 999 }, 100, 50).rightOffset).toBe(9);
    expect(clampView({ barWidth: 10, rightOffset: -999 }, 100, 50).rightOffset).toBe(-49);
    // nothing to clamp against before data arrives or before layout
    for (const view of [
      { barWidth: 8, rightOffset: 5 },
      { barWidth: 10, rightOffset: -20 },
    ]) {
      expect(clampView(view, 100, 0)).toEqual(view);
    }
    expect(clampView({ barWidth: 8, rightOffset: 5 }, 0, 50).rightOffset).toBe(0);
  });
});

it('barAt gives the bar under a point of the plot, the nearest one beside the bars, and none outside', () => {
  const plot = { width: 100, height: 50 };
  const at = (x: number, y = 25, length = 5) => barAt({ barWidth: 10, rightOffset: 2 }, plot, length, { x, y });
  // Five bars from 30 to 80.
  expect([30, 39, 41, 79].map((x) => at(x))).toEqual([0, 0, 1, 4]);
  expect([0, 99].map((x) => at(x))).toEqual([0, 4]);
  expect([at(0, 0), at(99, 49)]).toEqual([0, 4]);
  expect([at(-1), at(100), at(50, -1), at(50, 50), at(50, 25, 0)]).toEqual([null, null, null, null, null]);
  // Of a module: at a bar that is none there is nothing, and without a price there is still the time.
  expect([at(NaN), at(41, NaN)]).toEqual([null, 1]);
});

describe('keepPlace', () => {
  const bars = (...times: number[]) => times.map((time) => bar(time));
  const at = (rightOffset: number) => ({ barWidth: 7, rightOffset });

  it('keeps following the last bar', () => {
    const before = bars(1, 2, 3);
    for (const rightOffset of [5, 0, -0.5]) {
      expect(keepPlace(at(rightOffset), before, bars(7, 8), 5)).toEqual(at(rightOffset));
    }
  });

  it('leaves the bar at the right edge where it was', () => {
    const before = bars(1, 2, 3, 4, 5, 6);
    // bar 4 is the last one inside the plot, wholly at -2 and in part at -2.4
    for (const [rightOffset, part] of [
      [-2, 0],
      [-2.4, -0.4],
    ] as const) {
      const kept = (...after: number[]) => keepPlace(at(rightOffset), before, bars(...after), 5).rightOffset;
      expect(kept(1, 2, 3, 4, 5, 6)).toBeCloseTo(-2 + part, 10);
      expect(kept(1, 2, 3, 4, 5, 6, 7, 8)).toBeCloseTo(-4 + part, 10);
      // starts elsewhere
      expect(kept(-1, 0, 1, 2, 3, 4, 5, 6)).toBeCloseTo(-2 + part, 10);
      expect(kept(4, 5)).toBeCloseTo(-1 + part, 10);
      expect(kept(3, 4)).toBeCloseTo(part, 10);
      // misses bar 4, so bar 3 takes its place
      expect(kept(1, 2, 3, 5, 6)).toBeCloseTo(-2 + part, 10);
    }
    expect(keepPlace(at(-2), before, before, 5).barWidth).toBe(7);
  });

  it('goes to the last bar when the new list does not have the time', () => {
    const before = bars(1, 2, 3, 4, 5, 6);
    for (const after of [bars(5, 6, 7), bars(1, 2, 3), bars()]) {
      expect(keepPlace(at(-2), before, after, 3)).toEqual(at(3));
    }
    expect(keepPlace(at(-2), [], before, 3)).toEqual(at(3));
  });
});

it('places right of the last bar count only for whoever asks for them', () => {
  const view = { barWidth: 10, rightOffset: 20 };
  expect([visibleRange(view, 400, 100), visibleRange(view, 400, 100, Infinity)]).toEqual([
    { from: 80, to: 99 },
    { from: 80, to: 119 },
  ]);
  const at = (x: number, last?: number) => barAt(view, { width: 400, height: 50 }, 100, { x, y: 1 }, last);
  expect([at(395), at(395, Infinity), at(-1, Infinity)]).toEqual([99, 119, null]);
});
