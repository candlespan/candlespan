import { expect, test } from 'vitest';
import { canScale, priceMargin, resolveConfig } from '../../../src/chart/config.ts';
import type { FrameLayout } from '../../../src/chart/frame-layout.ts';
import type { ShownPlace } from '../../../src/place-rules.ts';
import { ShowPlace } from '../../../src/places/show-place.ts';
import { filling, showing } from '../../../src/places/showing.ts';
import { ViewState } from '../../../src/chart/view-state.ts';
import { PriceAxis, type PriceRange } from '../../../src/scale/price-axis.ts';
import { PRICES } from '../../../src/scale/scale-in-use.ts';
import { visibleRange } from '../../../src/scale/view.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { ChartOptions } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';

const WIDTH = 744;
const limits = { minBarWidth: 0.5, maxBarWidth: 64 };

test('the view for a span: the middle, and narrower bars only if it does not fit', () => {
  const view = { barWidth: 8, rightOffset: 5 };
  const of = (from: number, to: number, length = 120) => showing(view, WIDTH, length, { from, to }, limits);
  expect(of(100, 110)).toBe(view);
  expect(of(20, 20)).toEqual({ barWidth: 8, rightOffset: -53 });
  expect(of(20, 60)).toEqual({ barWidth: 8, rightOffset: -33 });
  const all = of(0, 119)!;
  expect([all.barWidth, all.rightOffset]).toEqual([expect.closeTo(4.96), expect.closeTo(15)]);
  // Right of the last bar.
  expect(of(119, 139)).toEqual({ barWidth: 8, rightOffset: 56 });
  expect(of(0, 1500, 1501)).toBeNull();
});

test('the view that a span fills: edge to edge, and the middle or the end of it where the zoom stops', () => {
  const of = (from: number, to: number, free = 0, length = 120) => filling(WIDTH, length, { from, to, free }, limits);
  const seen = ({ view }: ReturnType<typeof filling>, length = 120) => visibleRange(view, WIDTH, length);
  const middle = of(20, 81);
  expect([seen(middle), middle.view.barWidth, middle.isWhole]).toEqual([{ from: 20, to: 81 }, 12, true]);
  const latest = of(100, 119, 11);
  expect([seen(latest), latest.view.rightOffset, latest.isWhole]).toEqual([{ from: 100, to: 119 }, 11, true]);
  // One bar would be wider than the zoom goes.
  const one = of(50, 50);
  expect(one).toEqual({
    view: { barWidth: 64, rightOffset: expect.closeTo(-69 + (744 / 64 - 1) / 2) as number },
    isWhole: true,
  });
  // More than the plot can hold: its newest part.
  const all = of(0, 1999, 0, 2000);
  expect([seen(all, 2000), all.view.barWidth, all.isWhole]).toEqual([{ from: 512, to: 1999 }, 0.5, false]);
});

/** Frames by hand: bars at 0, 10, 20 and so on, up to 1190, of which the first `missing` are not loaded yet. */
function charted({
  missing = 0,
  options = {},
  range = { min: 40, max: 60 },
  log = false,
}: { missing?: number; options?: Partial<ChartOptions>; range?: PriceRange; log?: boolean } = {}) {
  const config = { ...resolveConfig(options as ChartOptions) };
  const viewState = new ViewState({ ...config.view, barWidth: 8, rightBars: 5 });
  const all = Array.from({ length: 120 }, (_, i) => ({ ...bar(i * 10), low: 45, high: 55 }));
  const chart = {
    viewState,
    redraws: 0,
    bars: all.slice(missing),
    complete: false,
    future: null as ((index: number) => number) | null,
    width: WIDTH,
    place: new ShowPlace({
      viewState,
      limits: () => config.view,
      margin: () => (canScale(config) ? priceMargin(config) : null),
      redraw: () => chart.redraws++,
    }),
    /** What the frame wants: older bars. */
    frame() {
      const { bars, complete, future, width } = chart;
      const scale = log ? { ...PRICES, logarithm } : PRICES;
      const axis = new PriceAxis(viewState.manualRange ?? range, 100, scale.logarithm);
      const layout = { width, view: viewState.shown, panes: [{ axis }], scale } as unknown as FrameLayout;
      return chart.place.settle(layout, { bars, complete, tickSize: 0.01, future });
    },
    load(count: number) {
      chart.bars = all.slice(all.length - chart.bars.length - count);
    },
    /** The answer, once there is one. */
    ask(place: ShownPlace, module = { left: false }) {
      const asked: { answer?: boolean } = {};
      void chart.place.ask(place, module).then((answer) => (asked.answer = answer));
      return asked;
    },
    seen: () => {
      const { from, to } = visibleRange(viewState.shown, WIDTH, chart.bars.length)!;
      return [chart.bars[from]!.time, chart.bars[to]!.time];
    },
  };
  return chart;
}
const settled = () => new Promise((resolve) => setTimeout(resolve));

test('it moves, and answers after the frame that shows it', async () => {
  const chart = charted();
  const asked = chart.ask({ from: 200, to: 209 });
  await settled();
  expect([asked.answer, chart.viewState.shown.rightOffset, chart.redraws]).toEqual([undefined, 5, 1]);
  expect(chart.frame()).toBe(false);
  await settled();
  expect([asked.answer, chart.viewState.shown.rightOffset, chart.redraws]).toEqual([undefined, -53, 2]);
  chart.frame();
  await settled();
  expect(asked.answer).toBe(true);
  // Nothing is asked any more.
  chart.viewState.toLatest();
  chart.frame();
  expect(chart.viewState.shown.rightOffset).toBe(5);
});

test('what is in the plot stays, and the ends can change places', async () => {
  const chart = charted();
  const { changes, shown } = chart.viewState;
  const asked = chart.ask({ from: 1100, to: 1000 });
  chart.frame();
  chart.frame();
  await settled();
  expect([asked.answer, chart.viewState.changes, chart.viewState.shown]).toEqual([true, changes, shown]);
});

test('a time before the first bar loads first, up to five pages', async () => {
  const chart = charted({ missing: 100 });
  chart.viewState.place({ barWidth: 40, rightOffset: 5 });
  const asked = chart.ask({ from: 850 });
  for (let page = 0; page < 5; page++) {
    expect([chart.frame(), chart.frame(), chart.viewState.shown.rightOffset]).toEqual([true, true, 5]);
    chart.load(3);
  }
  expect(chart.bars[0]!.time).toBe(850);
  chart.frame();
  expect(chart.viewState.shown.rightOffset).not.toBe(5);
  chart.frame();
  await settled();
  expect(asked.answer).toBe(true);

  const { shown } = chart.viewState;
  const tooFar = chart.ask({ from: 0, pages: 2 });
  expect(chart.frame()).toBe(true);
  chart.load(3);
  expect(chart.frame()).toBe(true);
  chart.load(3);
  expect(chart.frame()).toBe(false);
  await settled();
  expect([tooFar.answer, chart.viewState.shown]).toEqual([false, shown]);
});

test('it loads and moves nothing for a module that has left, and goes on for another one', async () => {
  const chart = charted({ missing: 100 });
  const module = { left: false };
  const { shown } = chart.viewState;
  const asked = chart.ask({ from: 850 }, module);
  expect(chart.frame()).toBe(true);
  module.left = true;
  chart.load(20);
  expect(chart.frame()).toBe(false);
  await settled();
  expect([asked.answer, chart.viewState.shown]).toEqual([false, shown]);

  const first = { left: false };
  const replaced = chart.ask({ from: 300 }, first);
  const other = chart.ask({ from: 600 });
  first.left = true;
  expect(chart.frame()).toBe(true);
  chart.load(40);
  chart.frame();
  chart.frame();
  await settled();
  expect([replaced.answer, other.answer]).toEqual([false, true]);
});

test('a range that fills the plot, also with what is empty after the last bar', async () => {
  const chart = charted();
  const shown = async (place: ShownPlace) => {
    const asked = chart.ask(place);
    chart.frame();
    chart.frame();
    await settled();
    const { rightOffset } = chart.viewState.shown;
    return [...chart.seen(), Math.round(rightOffset * 100) / 100, asked.answer];
  };
  expect(await shown({ from: 200, to: 509, fills: true })).toEqual([200, 500, -69, true]);
  expect(await shown({ from: 1000, fills: true })).toEqual([1000, 1190, 5, true]);
  expect(await shown({ from: 1000, rightBars: 0, fills: true })).toEqual([1000, 1190, 0, true]);
  expect(await shown({ from: 1000, to: 5000, fills: true })).toEqual([1000, 1190, 0, true]);
  expect(await shown({ from: 1000, to: 1190, rightBars: 20, fills: true })).toEqual([1000, 1190, 20, true]);
  // Not among the times that were asked for.
  expect(await shown({ from: 200, to: 500, rightBars: 20, fills: true })).toEqual([200, 500, -69, true]);
});

test('a range fills the plot also when its own prices have made the axis wider', async () => {
  const chart = charted();
  const asked = chart.ask({ from: 200, to: 500, fills: true });
  chart.frame();
  chart.width = WIDTH - 20;
  chart.frame();
  await settled();
  expect(asked.answer).toBeUndefined();
  chart.frame();
  await settled();
  expect([visibleRange(chart.viewState.shown, chart.width, 120), asked.answer]).toEqual([{ from: 20, to: 50 }, true]);
});

test('an axis that is another one with every frame ends the search', async () => {
  const chart = charted();
  const asked = chart.ask({ from: 200, to: 500, fills: true });
  for (let i = 0; i < 6; i++) {
    chart.width = WIDTH - (i % 2);
    chart.frame();
  }
  await settled();
  expect(asked.answer).toBe(true);
});

test('of a range that is too long its end is shown, and the answer is false', async () => {
  const chart = charted({ options: { view: { minBarWidth: 10 } } });
  const asked = chart.ask({ from: 0, to: 1000, fills: true });
  chart.frame();
  chart.frame();
  await settled();
  expect([chart.seen()[1], chart.viewState.shown.barWidth, asked.answer]).toEqual([1000, 10, false]);
});

test('no older bars: false at once', async () => {
  const chart = charted({ missing: 100 });
  chart.complete = true;
  const asked = chart.ask({ from: 850 });
  expect(chart.frame()).toBe(false);
  await settled();
  expect(asked.answer).toBe(false);
});

test('right of the last bar it counts on, as far as a layer knows', async () => {
  const chart = charted();
  const toLast = chart.ask({ from: 1390 });
  chart.frame();
  expect(chart.viewState.shown.rightOffset).toBe(5);
  chart.frame();
  chart.future = (index) => index * 10;
  const ahead = chart.ask({ from: 1390 });
  chart.frame();
  expect(chart.viewState.shown.rightOffset).toBe(56);
  chart.frame();
  // It never counts for ever.
  const never = chart.ask({ from: 1e12 });
  chart.frame();
  await settled();
  expect([toLast.answer, ahead.answer, never.answer]).toEqual([true, true, false]);
});

test('whoever asks last counts, and a chart that somebody else moves or holds stays with them', async () => {
  const chart = charted({ missing: 100 });
  const answers = [chart.ask({ from: 0 }), chart.ask({ from: 10 })];
  chart.frame();
  chart.viewState.zoom(100, 2, WIDTH, 20);
  const { shown } = chart.viewState;
  expect(chart.frame()).toBe(false);
  answers.push(chart.ask({ from: 0 }));
  chart.viewState.held = {} as NonNullable<ViewState['held']>;
  expect(chart.frame()).toBe(false);
  chart.viewState.held = null;
  answers.push(chart.ask({ from: 0 }));
  chart.place.end();
  await settled();
  expect(answers.map(({ answer }) => answer)).toEqual([false, false, false, false]);
  expect(chart.viewState.shown).toBe(shown);
});

test('prices come one frame later, only if they are out of the axis', async () => {
  const chart = charted();
  chart.ask({ from: 200, low: 45, high: 55 });
  chart.frame();
  chart.frame();
  expect(chart.viewState.manualRange).toBeNull();
  const asked = chart.ask({ low: 30, high: 50 });
  chart.frame();
  expect([chart.viewState.manualRange, chart.viewState.shown.rightOffset]).toEqual([null, -53]);
  chart.frame();
  await settled();
  expect([chart.viewState.manualRange, asked.answer]).toEqual([{ min: 27, max: 63 }, true]);
});

test('no place on a logarithm, or no axis to put the prices back: the times only', async () => {
  for (const [given, low] of [
    [{ log: true }, 0],
    [{ options: { priceAxis: false } }, 30],
    [{ options: { input: { priceAxis: false } } }, 30],
  ] as const) {
    const chart = charted(given);
    const asked = chart.ask({ from: 200, low });
    chart.frame();
    chart.frame();
    await settled();
    expect([chart.viewState.manualRange, chart.viewState.shown.rightOffset, asked.answer]).toEqual([null, -53, true]);
  }
});

test('the latest bar, with its price', async () => {
  const chart = charted();
  chart.viewState.pan(400, 0, null, 120, 0.01);
  chart.viewState.manualRange = { min: 1, max: 2 };
  const asked = chart.ask('latest');
  chart.frame();
  chart.frame();
  await settled();
  expect([asked.answer, chart.viewState.shown.rightOffset]).toEqual([true, 5]);
  expect(chart.viewState.manualRange!.max).toBeGreaterThan(55);
});

test('nothing to show', async () => {
  const chart = charted();
  const wrong = [
    {},
    { from: NaN },
    { from: 10, high: Infinity },
    { from: 10, fills: true, rightBars: NaN },
    { from: 10, fills: true, rightBars: Infinity },
  ];
  const asked = wrong.map((place) => chart.ask(place));
  await settled();
  expect([asked.map(({ answer }) => answer), chart.redraws]).toEqual([wrong.map(() => false), 0]);
});
