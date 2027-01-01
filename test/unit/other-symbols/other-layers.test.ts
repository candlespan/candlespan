// Layers in the prices of another symbol, with the layout of a chart and without the chart.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { paneFrames } from '../../../src/chart/pane-frame.ts';
import { layoutPanes, type PanesInput, type PaneSource } from '../../../src/chart/panes.ts';
import { guardLayer } from '../../../src/host/guard-layer.ts';
import { legendRows } from '../../../src/legend-rows.ts';
import type { Layer, OtherPrices, Painter, PointerAt } from '../../../src/module-types.ts';
import type { AllSymbols } from '../../../src/other-symbols/all-symbols.ts';
import { PriceAxis } from '../../../src/scale/price-axis.ts';
import { LINEAR, PRICES } from '../../../src/scale/scale-in-use.ts';
import { percent } from '../../../src/scale/percent.ts';
import { bar } from '../../helpers/bars.ts';
import { flush } from '../../helpers/loader-setup.ts';
import { others, owner } from '../../helpers/other-setup.ts';
import { feedOf } from '../../helpers/switching-setup.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 2, 13, 16));
});
afterEach(() => {
  vi.useRealTimers();
});

const HOUR = 3_600_000;
const START = Date.UTC(2026, 2, 13, 11);
/** Six hours of ACME, the last one is open. */
const bars = [100, 104, 108, 110, 115, 121].map((close, i) => bar(START + i * HOUR, close));
const VISIBLE = { from: 0, to: 5 };

type Given = Partial<Omit<Layer, 'other'>> & { price?(index: number): unknown };

/** A chart with SPX, and a function that puts layers of it into the main pane or the one below. */
async function setup(spx: readonly number[] = [50, 51, 52, 55, 58, 80]) {
  const main = feedOf('ACME');
  const t = others(main);
  const { all } = t;
  t.main.interval = '1h';
  const module = owner('index');
  const feed = feedOf('SPX');
  feed.trades = true;
  feed.pages = [spx.map((close, i) => bar(START + i * HOUR, close))];
  const symbol = all.load(module, 'SPX', feed);
  all.begin(true);
  await flush();
  const panes: { layers: Layer[] }[] = [{ layers: [] }, { layers: [] }];
  const add = ({ price = (index) => symbol.bars[index]?.close ?? null, ...layer }: Given = {}, pane = 0): Layer => {
    const own: Layer = { draw() {}, ...layer, other: { symbol, price, color: '#0891a8' } as OtherPrices };
    const guarded = guardLayer(all.layer(own, own.other!, module), {
      has: module.has,
      guard: module.guard,
      run: (run) => (run(), true),
      open: new Set(),
    });
    module.layers().push(guarded);
    panes[pane]!.layers.push(guarded);
    return guarded;
  };
  t.changed.length = 0;
  return {
    ...t,
    module,
    symbol,
    feed,
    panes,
    add,
    layout: (changes: Partial<PanesInput> = {}) => laidOut(all, panes, changes),
  };
}

function laidOut(all: AllSymbols, panes: readonly PaneSource[], changes: Partial<PanesInput> = {}) {
  const { chosen = LINEAR } = changes;
  const input: PanesInput = {
    bars,
    panes,
    manualRange: null,
    held: null,
    before: PRICES,
    picked: null,
    symbolName: 'ACME',
    tickSize: 0.01,
    language: { locale: 'en-US' },
    config: resolveConfig({ priceAxis: { margin: 0 } }),
    ...changes,
    chosen: all.scale(chosen, panes),
  };
  const layout = {
    ...layoutPanes(input, 400, VISIBLE),
    view: { barWidth: 10, rightOffset: 0 },
    width: 60,
    visible: VISIBLE,
  };
  const look = { bars, theme: {}, bodyWidth: 7, wickWidth: 1, legendHeight: () => 0 };
  return { ...layout, frames: paneFrames(layout as never, look as never) };
}

test('with one in the main pane it is percent, and the whole line fits', async () => {
  const { add, layout } = await setup();
  add();
  const { scale, auto } = layout();
  expect([scale.labels, scale.base]).toEqual(['percent', { time: bars[0]!.time, close: 100 }]);
  expect(auto).toEqual({ min: 100, max: 160 }); // SPX at 80 has gained 60 %
});

test('its own range counts too, and one that is none costs nothing', async () => {
  const { add, layout } = await setup();
  add({ range: () => ({ min: 40, max: 60 }) });
  expect(layout().auto).toEqual({ min: 80, max: 160 });
  const wrong = await setup();
  wrong.add({ range: () => ({ min: NaN, max: 1000 }) });
  expect(wrong.layout().auto).toEqual({ min: 100, max: 160 });
});

test('it is drawn and pressed in its own prices', async () => {
  const { add, layout } = await setup();
  const seen: unknown[] = [];
  const guarded = add({
    draw: (painter, frame) => {
      seen.push(frame.y(55), frame.value(frame.y(55)));
      painter.axisLabel(55, 'x', '#fff');
    },
    hit: (at, frame) => {
      seen.push(at.value, frame.y(at.value));
      return [{ distance: 1, press: (at) => void seen.push(at.value) }];
    },
  });
  const {
    frames: [frame],
  } = layout();
  const labels: number[] = [];
  guarded.draw({ axisLabel: (value: number) => labels.push(value) } as unknown as Painter, frame!);
  const y = frame!.y(110);
  expect([seen.splice(0), labels]).toEqual([[y, expect.closeTo(55, 9)], [110]]);
  const [hit] = [guarded.hit!({ value: 110, y } as PointerAt, frame!)].flat();
  hit!.press!({ value: 120 } as PointerAt);
  expect(seen).toEqual([55, y, 60]);
});

test('in a pane of its own the prices are real, and the main one stays in prices', async () => {
  const { add, layout, prices } = await setup();
  const y = vi.fn();
  const guarded = add({ draw: (_, frame) => y(frame.y(80)) }, 1);
  const { scale, frames, panes } = layout();
  expect(scale.labels).toBe('price');
  guarded.draw({} as Painter, frames[1]!);
  expect(y).toHaveBeenCalledWith(frames[1]!.y(80));
  expect([panes[1]!.axis!.range.max > 80, panes[1]!.axis!.range.max < 100, prices.fitted]).toEqual([true, true, 0]);
});

test('without a place it is neither drawn nor asked, and changes no range', async () => {
  const { add, layout } = await setup([-36.98, 10, 13, 20, 22, 21]);
  const [draw, hit, range] = [vi.fn(), vi.fn(), vi.fn(() => ({ min: 0, max: 1000 }))];
  const guarded = add({ draw, hit, range });
  const { auto, frames, scale } = layout();
  guarded.draw({} as Painter, frames[0]!);
  expect(guarded.hit!({ value: 1 } as PointerAt, frames[0]!)).toEqual([]);
  expect([draw, hit, range].map((each) => each.mock.calls.length)).toEqual([0, 0, 0]);
  expect([auto, scale.labels]).toEqual([{ min: 100, max: 121 }, 'percent']);
});

test.each([NaN, Infinity, undefined, null, '55'])('%s is no price', async (wrong) => {
  const { add, layout } = await setup();
  add({ price: (index) => (index === 5 ? wrong : 50) });
  expect(layout().auto).toEqual({ min: 100, max: 121 });
});

test('each bar is asked for once in a frame, and again in the next one', async () => {
  const { add, layout, panes, all } = await setup();
  const price = vi.fn(() => 50);
  add({ price });
  const chosen = all.scale(LINEAR, panes);
  price.mockClear();
  const input = {
    chosen,
    bars,
    panes,
    manualRange: null,
    held: null,
    before: PRICES,
    picked: null,
    symbolName: 'ACME',
    tickSize: 0.01,
    language: { locale: 'en-US' },
    config: resolveConfig({}),
  };
  for (let round = 0; round < 3; round++) {
    layoutPanes(input, 400, VISIBLE);
  }
  expect(price).toHaveBeenCalledTimes(6);
  layout();
  expect(price).toHaveBeenCalledTimes(12);
});

test('one that was taken back during the frame is not asked any more', async () => {
  const { add, layout, module } = await setup();
  const price = vi.fn(() => 50);
  add({ price });
  module.layers().length = 0;
  expect([layout().auto, price.mock.calls.length]).toEqual([{ min: 100, max: 121 }, 0]);
});

test('what the scale is made from stays the same object as long as nothing changes', async () => {
  const { add, all, panes } = await setup();
  const chosen = { labels: percent };
  expect(all.scale(chosen, panes)).toBe(chosen);
  add();
  const scale = all.scale(chosen, panes);
  expect(all.scale(chosen, [...panes])).toBe(scale);
  expect(all.scale({ ...chosen }, panes)).not.toBe(scale);
  const before = all.scale(chosen, panes);
  add();
  expect(all.scale(chosen, panes)).not.toBe(before);
});

test('a scale by hand: a new one in the main pane lets the prices fit, once, and not during a drag', async () => {
  const { add, all, panes, prices } = await setup();
  const frame = () => {
    laidOut(all, panes);
    return prices.fitted;
  };
  add({}, 1);
  expect(frame()).toBe(0);
  prices.held = true;
  add();
  expect([frame(), frame()]).toEqual([0, 0]);
  prices.held = false;
  expect([frame(), frame()]).toEqual([1, 1]);
  panes[0]!.layers.length = 0;
  expect(frame()).toBe(1);
  add();
  expect(frame()).toBe(2);
});

test('a drag keeps where it stands, whatever arrives', async () => {
  const { add, layout, feed } = await setup();
  const values: number[] = [];
  const guarded = add({
    hit: () => ({ distance: 0, drag: () => ({ move: (at) => void values.push(at.value), release() {}, cancel() {} }) }),
  });
  const { scale, frames, panes } = layout();
  const [hit] = [guarded.hit!({ value: 110 } as PointerAt, frames[0]!)].flat();
  const hold = hit!.drag!({ value: 110 } as PointerAt);
  feed.emit(bar(START, 25));
  layout({ held: { layer: guarded, axis: new PriceAxis(panes[0]!.axis!.range, 400) }, before: scale });
  hold.move({ value: 110, edge: false } as PointerAt & { edge: boolean });
  expect(values).toEqual([55]);
});

test('the base can be out of view, and then its bars are asked for as far as that', async () => {
  const { add, all, panes, feed, symbol } = await setup();
  const layout = laidOut(all, panes);
  const picked = { ...layout, scale: { ...layout.scale, base: { time: START - 50 * HOUR, close: 100 } } };
  feed.calls.length = 0;
  all.scale(LINEAR, panes);
  all.drawn({ ...picked, visible: { from: 5, to: 5 }, width: 10 } as never, bars);
  expect([feed.calls, symbol.missing]).toEqual([[], null]);
  add();
  all.scale(LINEAR, panes);
  all.drawn({ ...picked, visible: { from: 5, to: 5 }, width: 10 } as never, bars);
  expect([feed.calls, symbol.missing]).toEqual([[`bars before ${START}`], 'loading']);
});

test('the last bar of the chart ends without a price: its module hears of it', async () => {
  const { add, all, changed, panes } = await setup();
  const guarded = add();
  all.scale(LINEAR, panes);
  guarded.update!({ bars, interval: '1h', symbol: { timezone: 'UTC' }, complete: false, waited: 0 } as never);
  vi.advanceTimersByTime(HOUR - 1);
  expect(changed).toEqual([]);
  vi.advanceTimersByTime(1);
  expect(changed).toEqual(['index']);
});

test.each(['taken off', 'wait', 'destroy'] as const)('%s: no timer is left', async (end) => {
  const { add, all } = await setup();
  const guarded = add();
  const before = vi.getTimerCount();
  guarded.update!({ bars, interval: '1h', symbol: { timezone: 'UTC' }, complete: false, waited: 0 } as never);
  expect(vi.getTimerCount()).toBe(before + 1);
  if (end === 'taken off') {
    all.scale(LINEAR, [{ layers: [] }]);
  } else {
    all[end]();
  }
  expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
});

test('a symbol of nobody, or of another module', async () => {
  const { all, symbol } = await setup();
  const layer: Layer = { draw() {} };
  for (const given of [undefined, {}, { ...symbol }, symbol]) {
    expect(() => all.layer(layer, { symbol: given, price: () => 1 } as unknown as OtherPrices, owner('else'))).toThrow(
      'other.symbol has to come from loadSymbol',
    );
  }
});

/** What the row says at a bar, as one text. */
const rowOf = (layer: Layer, index: number) => {
  const row = layer.legend!(index);
  return row && [...row.values.map(({ text }) => text), row.note?.text ?? ''].join(' ').trim();
};
const data = {
  bars,
  symbol: { id: 'ACME', name: 'ACME', tickSize: 0.01, timezone: 'Etc/UTC', intervals: ['1h' as const] },
  complete: true,
  interval: '1h' as const,
  waited: 0,
};

test('row and tag have the percentage of the axis, and the tag stands where that is', async () => {
  const { add, layout, symbol } = await setup();
  const guarded = add({ legend: legendRows(() => ({ label: '', values: [] })) });
  guarded.update!(data);
  const { frames, panes } = layout();
  const axisLabel = vi.fn();
  guarded.draw({ axisLabel, text() {} } as unknown as Painter, frames[0]!);
  expect(axisLabel.mock.calls).toEqual([[160, '+60.00%', '#0891a8']]);
  expect(panes[0]!.relative!.tag(160)).toBe('+60.00%');
  expect([rowOf(guarded, 5), rowOf(guarded, 3)]).toEqual(['+60.00% 80.00', '+10.00% 55.00']);
  expect(symbol.live).toBe(true);
});

test('in the main pane the name stands beside the tag, a long one is cut', async () => {
  const { add, layout, symbol } = await setup();
  const [guarded] = [add(), add()];
  guarded!.update!(data);
  const { frames } = layout();
  const text = vi.fn();
  const draw = () => guarded!.draw({ axisLabel() {}, text } as unknown as Painter, frames[0]!);
  draw();
  vi.spyOn(symbol, 'info', 'get').mockReturnValue({ ...symbol.info!, name: 'EXCHANGE:SPX500' });
  draw();
  expect(text.mock.calls.map(([, , name]) => name)).toEqual(['AAPL', 'EXCHANGE:SP…']);
});

test('a value outside of the pane has no name there, as it has no tag', async () => {
  const { add, layout } = await setup();
  const [guarded] = [add(), add()];
  guarded!.update!(data);
  const [frame] = layout().frames;
  const named = (y: number) => {
    const text = vi.fn();
    guarded!.draw({ axisLabel() {}, text } as unknown as Painter, { ...frame!, y: () => y });
    return text.mock.calls.map(([, at]) => at);
  };
  const { height } = frame!;
  expect([-1, 0, height, height + 1].map(named)).toEqual([[], [9], [height - 9], []]);
});

test('two tags at one price stand below each other, and the next frame counts anew', async () => {
  const { add, layout } = await setup();
  const both = [add(), add()];
  for (const each of both) {
    each!.update!(data);
  }
  const placed = () => {
    const [frame] = layout().frames;
    const axisLabel = vi.fn();
    for (const each of both) {
      each!.draw({ axisLabel, text() {} } as unknown as Painter, frame!);
    }
    // The chart keeps a tag inside of the pane.
    return axisLabel.mock.calls.map(([value]) => Math.max(9, frame!.y(value)));
  };
  const [upper, lower] = placed();
  expect(lower! - upper!).toBeCloseTo(19);
  expect(placed()).toEqual([upper, lower]);
});

test('in a pane of its own: its price, and no percentage', async () => {
  const { add, layout } = await setup();
  const guarded = add({ legend: legendRows(() => ({ label: '', values: [] })) }, 1);
  guarded.update!(data);
  const { frames } = layout();
  const axisLabel = vi.fn();
  guarded.draw({ axisLabel, text() {} } as unknown as Painter, frames[1]!);
  expect([axisLabel.mock.calls, rowOf(guarded, 5)]).toEqual([[[80, '80.00', '#0891a8']], '80.00']);
});

test('at or below 0 where the percentages begin: the row says that there is none', async () => {
  const { add, layout } = await setup([-36.98, 10, 13, 20, 22, 21]);
  const guarded = add({ legend: legendRows(() => null) });
  guarded.update!(data);
  layout();
  expect(rowOf(guarded, 5)).toBe('No percentage 21.00');
});

test('a layer that tells the dates right of the last bar still does', async () => {
  const { add } = await setup();
  expect(add().future).toBeUndefined();
  expect(add({ future: (index) => START + index * HOUR }).future?.(6)).toBe(START + 6 * HOUR);
});

test('one that has ended or not begun where the percentages count from says so, on the clock of the chart', async () => {
  const DAY = 24 * HOUR;
  const ended = await setup([]);
  const begun = await setup([]);
  const at = async ({ symbol, add, layout, main }: Awaited<ReturnType<typeof setup>>, time: number) => {
    vi.spyOn(symbol, 'bars', 'get').mockReturnValue([bar(time, 50)]);
    vi.spyOn(symbol, 'status', 'get').mockReturnValue('ready');
    vi.spyOn(symbol, 'live', 'get').mockReturnValue(true);
    vi.spyOn(symbol, 'missingAt').mockReturnValue(null);
    const guarded = add({ price: () => null, legend: legendRows(() => ({ label: '', values: [] })) });
    guarded.update!(data);
    layout();
    const rows = [rowOf(guarded, 5)];
    main.timezone = 'Asia/Tokyo';
    // Some dates have a space that does not break.
    return [...rows, rowOf(guarded, 5)].map((said) => said!.replace(/\s/g, ' '));
  };
  expect(await at(ended, START - 30 * DAY)).toEqual([
    'Last price: Feb 11, 2026, 11:00',
    'Last price: Feb 11, 2026, 20:00',
  ]);
  expect(await at(begun, START + 4 * HOUR)).toEqual([
    'First price: Mar 13, 2026, 15:00',
    'First price: Mar 14, 2026, 00:00',
  ]);
});
