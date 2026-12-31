import { describe, expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import type { FrameLayout } from '../../../src/chart/frame-layout.ts';
import { ViewState } from '../../../src/chart/view-state.ts';
import { PriceAxis, type PriceRange } from '../../../src/scale/price-axis.ts';
import { PRICES, type ScaleInUse } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { ChartOptions } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const viewOf = (view?: ChartOptions['view']) => resolveConfig({ view }).view;
const viewState = (view?: ChartOptions['view']) => new ViewState(viewOf(view));

interface Given {
  width?: number;
  auto?: PriceRange | null;
  scale?: ScaleInUse;
}

/** Of a chart of 200 px with an extra pane, so 100 px for the prices, from 0 to 100 without `auto`. */
function layout({ width = 80, auto = null, scale = PRICES }: Given = {}): FrameLayout {
  const axis = new PriceAxis(auto ?? { min: 0, max: 100 }, 100, scale.logarithm);
  const main = { top: 0, height: 100, axis, ticks: [], format: String };
  const panes = [main, { ...main, top: 100, axis: new PriceAxis({ min: 0, max: 1 }, 100) }];
  const visible = auto && { from: 0, to: 2 };
  return { view: { barWidth: 8, rightOffset: 5 }, width, height: 200, visible, timeTicks: [], panes, auto, scale };
}

test('a narrow plot clamps what is shown, not what is wanted', () => {
  const state = viewState();
  state.fit(40, 100); // 5 bars of 8 px: room for 4 empty ones
  expect([state.shown.rightOffset, state.view.rightOffset]).toEqual([4, 5]);
  state.fit(800, 100);
  expect(state.shown.rightOffset).toBe(5);
});

test('interaction continues from what is shown', () => {
  const state = viewState();
  state.fit(40, 100);
  state.pan(8, 0, layout({ width: 40 }), 100, 0.01);
  expect([state.shown.rightOffset, state.view.rightOffset]).toEqual([3, 3]);
});

test('panning stops at the ends of the data and tells how much of it was applied', () => {
  const state = viewState();
  expect(state.pan(16, 0, layout(), 100, 0.01)).toBe(16);
  expect(state.shown.rightOffset).toBe(3);
  // At most 9 of the 10 bars that fit in are empty, and the first bar stays in view.
  expect(state.pan(-1000, 0, layout(), 100, 0.01)).toBe(-48);
  expect(state.pan(10_000, 0, layout(), 100, 0.01)).toBe(108 * 8);
  expect(state.shown.rightOffset).toBe(-99);
  expect(state.changes).toBe(3);
});

test('before the first layout a pan moves the view and no price range', () => {
  const state = viewState();
  state.manualRange = { min: 0, max: 100 };
  expect(state.pan(16, 50, null, 100, 0.01)).toBe(16);
  state.scalePrice(2, null, [bar(1)], 0.01);
  expect(state.manualRange).toEqual({ min: 0, max: 100 });
});

test('zoom keeps the bar under the pointer and stops at the ends of the data', () => {
  const state = viewState();
  state.zoom(40, 2, 80, 100);
  expect(state.shown).toEqual({ barWidth: 16, rightOffset: 2.5 });
  state.zoom(0, 0.1, 80, 1);
  expect(state.shown.barWidth).toBeCloseTo(1.6);
  expect(state.shown.rightOffset).toBeCloseTo(47.5);
  expect(state.changes).toBe(2);
});

test('the latest bar and new data: both go to the end and keep the zoom, only new data drops the price range', () => {
  const state = viewState();
  const manualRange = { min: 0, max: 100 };
  for (const [act, range] of [
    ['toLatest', manualRange],
    ['reset', null],
  ] as const) {
    state.view = state.shown = { barWidth: 20, rightOffset: -50 };
    state.manualRange = manualRange;
    const { changes } = state;
    state[act]();
    expect([state.view, state.shown]).toEqual(Array(2).fill({ barWidth: 20, rightOffset: 5 }));
    expect(state.manualRange).toEqual(range);
    expect(state.changes).toBe(changes + 1);
  }
});

test('another symbol forgets the held scale', () => {
  const state = viewState();
  expect(state.held).toBeNull();
  state.held = { layer: { draw() {} }, axis: new PriceAxis({ min: 0, max: 100 }, 100) };
  state.toLatest();
  expect(state.held).not.toBeNull();
  state.reset();
  expect(state.held).toBeNull();
});

test('a new bar moves a view that is scrolled back, so its bars stay in place', () => {
  const state = viewState();
  state.view = state.shown = { barWidth: 8, rightOffset: -20 };
  state.append(2);
  expect([state.view.rightOffset, state.shown.rightOffset, state.changes]).toEqual([-22, -22, 0]);
});

test('fit tells whether the picture moves', () => {
  const state = viewState();
  expect([800, 40, 40, 800].map((width) => state.fit(width, 100))).toEqual([false, true, false, true]);
});

test('a hand-scaled price range follows the pointer by the height of the main pane alone', () => {
  const state = viewState();
  state.manualRange = { min: 0, max: 100 };
  state.pan(0, 50, layout(), 3, 0.01);
  expect(state.manualRange).toEqual({ min: 50, max: 150 });
});

test('two pans between two frames add up', () => {
  const state = viewState();
  const drawn = layout();
  state.manualRange = { min: 0, max: 100 };
  for (let i = 0; i < 2; i++) {
    state.pan(0, 10, drawn, 3, 0.01);
  }
  expect(state.manualRange).toEqual({ min: 20, max: 120 });
});

test('without an axis, and with a height of 0, a pan moves no price', () => {
  const [main, own] = layout().panes;
  for (const changes of [{ axis: null }, { height: 0, axis: new PriceAxis({ min: 0, max: 100 }, 0) }]) {
    const state = viewState();
    state.manualRange = { min: 0, max: 100 };
    state.pan(0, 10, { ...layout(), panes: [{ ...main!, ...changes }, own!] }, 3, 0.01);
    expect(state.manualRange).toEqual({ min: 0, max: 100 });
  }
});

test('scaling a range that a layer made wide starts from it, without a jump', () => {
  // A flat price far from zero: a limit made from the candles alone would lose them.
  const bars = [bar(1, 100), bar(2, 100), bar(3, 100)];
  const state = viewState();
  const wide = layout({ auto: { min: -120, max: 120 } });
  for (const span of [241, 242]) {
    state.scalePrice(span / (span - 1), wide, bars, 0.01);
    expect(state.manualRange!.max - state.manualRange!.min).toBeCloseTo(span);
  }
});

test('the price is not scaled by a factor that is none, or while no bar is shown', () => {
  const bars = [bar(1), bar(2), bar(3)];
  const ready = layout({ auto: { min: 9, max: 11 } });
  const scaled = (factor: number, given = ready, list = bars) => {
    const state = viewState();
    state.scalePrice(factor, given, list, 0.01);
    return state.manualRange;
  };
  expect(scaled(2)).toEqual({ min: 8, max: 12 });
  for (const factor of [0, -1, NaN]) {
    expect(scaled(factor)).toBeNull();
  }
  for (const missing of [layout(), { ...ready, visible: null }, { ...ready, auto: null }]) {
    expect(scaled(2, missing)).toBeNull();
  }
  // The bars were replaced by fewer ones since that layout.
  expect(scaled(2, ready, bars.slice(0, 2))).toBeNull();
});

describe('a range by hand and a logarithm', () => {
  const auto = { min: 90, max: 110 };
  const logarithmic = layout({ auto, scale: { ...PRICES, logarithm } });
  const settled = (manualRange: PriceRange, drawn = logarithmic, held = false) => {
    const state = viewState();
    state.manualRange = manualRange;
    if (held) {
      state.held = { layer: { draw() {} }, axis: drawn.panes[0]!.axis! };
    }
    state.settle(drawn, 0.01);
    return state;
  };

  test('settle drops a range without a place, and not during a drag', () => {
    for (const range of [
      { min: -10, max: 120 },
      { min: 0, max: 120 },
    ]) {
      expect(settled(range).manualRange).toBeNull();
      expect(settled(range, logarithmic, true).manualRange).toBe(range);
      expect(settled(range, layout({ auto })).manualRange).toBe(range);
      // Nothing was drawn, for example in a plot that is narrow for a moment.
      expect(settled(range, { ...logarithmic, visible: null }).manualRange).toBe(range);
    }
    const range = { min: 80, max: 120 };
    expect(settled(range).manualRange).toBe(range);
    const automatic = viewState();
    automatic.settle(logarithmic, 0.01);
    expect(automatic.manualRange).toBeNull();
  });

  test('after a switch the zoom goes on from a range above 0', () => {
    const bars = [bar(1), bar(2), bar(3)];
    const zoomed = (range: PriceRange) => {
      const state = settled(range);
      state.scalePrice(1.1, logarithmic, bars, 0.01);
      return state.manualRange!;
    };
    const { min, max } = zoomed({ min: -10, max: 120 });
    expect(min).toBeCloseTo(90 / (11 / 9) ** 0.05, 9);
    expect(max).toBeCloseTo(110 * (11 / 9) ** 0.05, 9);
    // The part near 0 that a logarithm cannot show: a drag goes on from what was drawn.
    const state = settled({ min: 0.001, max: 5 });
    expect(state.manualRange).toEqual({ min: 0.0051, max: 5 });
  });

  test('a pan goes by places, and stops where a price would round to 0', () => {
    const state = settled({ min: 1, max: 100 });
    state.pan(0, 50, logarithmic, 3, 0.01);
    expect(state.manualRange!.min).toBeCloseTo(10, 9);
    expect(state.manualRange!.max).toBeCloseTo(1000, 6);
    state.pan(0, -1e6, logarithmic, 3, 0.01);
    expect(state.manualRange!.min).toBeCloseTo(0.0051, 12);
    state.pan(0, -1e6, logarithmic, 3, 1e-8);
    expect(state.manualRange!.min).toBeCloseTo(9e-5, 12);
  });
});

test('the oldest bar that is needed, as long as the last one is out of view', () => {
  const bars = Array.from({ length: 100 }, (_, i) => bar(i));
  const oldest = (rightOffset: number, width = 80, list = bars, history = 0) => {
    const state = viewState();
    state.shown = { barWidth: 8, rightOffset };
    return state.oldestNeeded(list, width, history);
  };
  // Ten bars fit in, eleven when the outer ones are cut.
  expect([-20, -20.5, -99].map((offset) => oldest(offset))).toEqual([70, 69, 0]);
  // The last bar, or a part of it.
  expect([5, 0, -0.9].map((offset) => oldest(offset))).toEqual([Infinity, Infinity, Infinity]);
  expect(oldest(-1)).toBe(89);
  expect(oldest(-20, 8000)).toBe(0);
  // Nothing is drawn.
  expect([oldest(-20, 0), oldest(-20, 80, [])]).toEqual([Infinity, Infinity]);
  // With the bars that a layer needs before it, as far as there are any.
  expect([1, 69, 70, 71, Infinity].map((history) => oldest(-20, 80, bars, history))).toEqual([69, 1, 0, 0, 0]);
  // A module can ask for anything.
  expect(oldest(-20, 80, bars, 2.5)).toBe(67);
  expect(oldest(0, 80, bars, 50)).toBe(Infinity);
});

test('new bars keep a hand-scaled price range only while one of them shows in it', () => {
  const before = [bar(1, 100), bar(2, 101), bar(3, 102)];
  const replaced = (after: typeof before) => {
    const state = viewState();
    state.manualRange = { min: 90, max: 110 };
    state.replace(before, after, 80);
    // What a held drag ran past the old ends no longer counts.
    expect(state.changes).toBe(1);
    return state.manualRange;
  };
  expect(replaced(before)).toEqual({ min: 90, max: 110 });
  // after a split
  expect(replaced([bar(1, 25), bar(2, 25), bar(3, 26)])).toBeNull();
  expect(replaced([bar(1, 400), bar(2, 400), bar(3, 400)])).toBeNull();
  expect(replaced([bar(1, 25), bar(2, 25), bar(3, 100)])).toEqual({ min: 90, max: 110 });
  // bar 0 is out of view
  expect(replaced([bar(0, 100), ...Array.from({ length: 20 }, (_, i) => bar(i + 1, 25))])).toBeNull();
  expect(replaced([])).toBeNull();
  // The automatic range needs no decision.
  const automatic = viewState();
  automatic.replace(before, before, 80);
  expect(automatic.manualRange).toBeNull();
});

describe('the configuration', () => {
  const at = (barWidth: number, rightOffset: number) => ({ barWidth, rightOffset });

  test('says where a chart starts, and where the end of the data is', () => {
    const state = viewState({ barWidth: 20, rightBars: 2 });
    expect([state.view, state.shown]).toEqual([at(20, 2), at(20, 2)]);
    for (const act of ['toLatest', 'reset'] as const) {
      state.view = state.shown = at(30, -50);
      state[act]();
      expect([state.view, state.shown]).toEqual([at(30, 2), at(30, 2)]);
    }
    // Bars of another time than the ones before.
    state.view = state.shown = at(30, -2);
    state.replace([bar(1), bar(2), bar(3), bar(4)], [bar(7), bar(8)], 80);
    expect(state.view).toEqual(at(30, 2));
  });

  test('limits the zoom', () => {
    const state = viewState({ minBarWidth: 5, maxBarWidth: 12 });
    state.zoom(0, 100, 80, 100);
    expect(state.shown.barWidth).toBe(12);
    state.zoom(0, 0.001, 80, 100);
    expect(state.shown.barWidth).toBe(5);
  });

  test('another bar width applies at once and keeps the place', () => {
    const state = viewState();
    state.view = state.shown = at(30, -50);
    state.fit(800, 100);
    state.configure(viewOf({ barWidth: 10 }));
    expect([state.view, state.shown, state.changes]).toEqual([at(10, -50), at(10, -50), 1]);
    // Back to the default is another one too.
    state.configure(viewOf());
    expect(state.shown).toEqual(at(8, -50));
  });

  test('any other change keeps the zoom, but not beyond a new limit', () => {
    const state = viewState();
    state.view = state.shown = at(30, -50);
    state.configure(viewOf({ rightBars: 9, maxBarWidth: 60, minBarWidth: 1 }));
    expect([state.view, state.shown, state.changes]).toEqual([at(30, -50), at(30, -50), 0]);
    state.configure(viewOf({ maxBarWidth: 20 }));
    expect([state.view, state.shown]).toEqual([at(20, -50), at(20, -50)]);
    state.configure(viewOf({ minBarWidth: 25, barWidth: 40 }));
    expect(state.shown).toEqual(at(40, -50));
  });

  test('a limit alone moves the bar width that a chart starts with', () => {
    const start = (view: ChartOptions['view']) => viewState(view).shown.barWidth;
    expect([start({ maxBarWidth: 5 }), start({ minBarWidth: 20 }), start({ minBarWidth: 8, maxBarWidth: 8 })]).toEqual([
      5, 20, 8,
    ]);
  });

  test('a limit alone keeps a zoom that it allows, also when it does not allow the default', () => {
    for (const [before, zoomed, after, expected] of [
      [undefined, 40, { minBarWidth: 10 }, 40],
      [{ minBarWidth: 10 }, 40, { minBarWidth: 4 }, 40],
      [{ minBarWidth: 10 }, 50, undefined, 50],
      [{ minBarWidth: 10 }, 50, { minBarWidth: 12 }, 50],
      [undefined, 2, { maxBarWidth: 5 }, 2],
      [{ maxBarWidth: 5 }, 2.4, { maxBarWidth: 6 }, 2.4],
      [{ maxBarWidth: 5 }, 2.4, undefined, 2.4],
      [undefined, 2, { minBarWidth: 10 }, 10],
      [undefined, 40, { maxBarWidth: 5 }, 5],
    ] as const) {
      const state = viewState(before);
      state.view = state.shown = at(zoomed, -50);
      state.configure(viewOf(after));
      expect(state.shown, JSON.stringify([before, zoomed, after])).toEqual(at(expected, -50));
      expect(state.changes).toBe(zoomed === expected ? 0 : 1);
    }
  });

  test('another bar width keeps the wanted view of a plot that is narrow for a moment', () => {
    const state = viewState();
    state.fit(40, 100);
    state.configure(viewOf({ barWidth: 10 }));
    expect(state.view).toEqual(at(10, 5));
  });
});

const limits = { barWidth: 8, minBarWidth: 2, maxBarWidth: 40 };

test.each([
  [20, 20],
  [200, 40],
  [0, 2],
  [-5, 2],
  [Infinity, 40],
  ...[undefined, null, '20', Number.NaN, {}].map((wrong) => [wrong, 8]),
])('the zoom of a place, %j, over that of the page: %d', (barWidth, wanted) => {
  expect(new ViewState(viewOf(limits), barWidth).shown.barWidth).toBe(wanted);
});

test('the zoom of a place stays over an update with the same bar width, and goes with another one', () => {
  const state = new ViewState(viewOf(limits), 20);
  state.configure(viewOf({ ...limits, rightBars: 1 }));
  expect(state.shown.barWidth).toBe(20);
  state.configure(viewOf({ ...limits, barWidth: 12 }));
  expect(state.shown.barWidth).toBe(12);
});
