import { describe, expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { LabelSpacing, layoutFrame, type LayoutInput } from '../../../src/chart/frame-layout.ts';
import { ViewState } from '../../../src/chart/view-state.ts';
import type { Layer } from '../../../src/module-types.ts';
import type { PriceRange } from '../../../src/scale/price-axis.ts';
import { percent } from '../../../src/scale/percent.ts';
import { LINEAR, PRICES } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { ChartOptions } from '../../../src/types.ts';
import { bar, generateBars } from '../../helpers/bars.ts';

const input: LayoutInput = {
  size: { width: 800, height: 500 },
  bars: generateBars(120),
  view: { barWidth: 8, rightOffset: 5 },
  manualRange: null,
  held: null,
  chosen: LINEAR,
  picked: null,
  symbolName: 'AAPL',
  before: PRICES,
  panes: [{ layers: [] }],
  tickSize: 0.01,
  interval: '1m',
  timezone: 'UTC',
  language: { locale: 'en-US' },
  config: resolveConfig({}),
};
const layout = (changes: Partial<LayoutInput> = {}) => {
  const { panes, ...rest } = layoutFrame({ ...input, ...changes }, (text) => text.length * 7);
  return { ...rest, panes: panes.map((pane) => ({ ...pane, range: pane.axis?.range ?? null })) };
};
const layer = (min: number, max: number): Layer => ({ range: () => ({ min, max }), draw() {} });
const main = (...layers: Layer[]) => ({ panes: [{ layers }] });

test('the axis has room for the last price also when no visible bar is near it', () => {
  const start = Date.UTC(2026, 0, 1);
  // 200 cheap bars, then a jump. The view is scrolled back to where only cheap ones are visible.
  const at = (i: number, price: number) => bar(start + i * 60_000, price);
  const cheap = Array.from({ length: 200 }, (_, i) => at(i, 5));
  const axisWidth = (lastPrice: number) => {
    const { width, visible } = layoutFrame(
      {
        ...input,
        size: { width: 400, height: 300 },
        bars: [...cheap, at(200, lastPrice)],
        view: { barWidth: 8, rightOffset: -100 },
      },
      (text) => text.length * 8,
    );
    expect(visible!.to).toBeLessThan(200);
    return 400 - width;
  };
  expect(axisWidth(5)).toBe(56);
  expect(axisWidth(1_234_567.89)).toBeGreaterThanOrEqual('1,234,567.89'.length * 8);
});

test('a last price that ticks does not move the plot, although a 1 is narrower than other digits', () => {
  // As wide as in the font of macOS. Only 102.25 is above a step of 8 px.
  const measure = (text: string) =>
    [...text].reduce((sum, char) => sum + (char === '1' ? 5.57 : char === '.' ? 3.3 : 7.5), 0);
  const start = Date.UTC(2026, 0, 1);
  const widths = [111.11, 102.16, 102.25, 103.12].map((price) => {
    const bars = Array.from({ length: 100 }, (_, i) => bar(start + i * 60_000, i < 99 ? 111 : price));
    return layoutFrame({ ...input, bars, manualRange: { min: 111, max: 111.11 } }, measure).width;
  });
  expect(new Set(widths).size).toBe(1);
});

describe('the axis has room before a price gets one more digit', () => {
  const start = Date.UTC(2026, 0, 1);
  const barsAt = (price: number) => Array.from({ length: 100 }, (_, i) => bar(start + i * 60_000, price));
  const widthOf = (bars: LayoutInput['bars']) => layoutFrame({ ...input, bars }, (text) => text.length * 8).width;

  test('and only then, not for a price far below', () => {
    expect(widthOf(barsAt(95))).toBe(widthOf(barsAt(100)));
    expect(widthOf(barsAt(50))).toBeGreaterThan(widthOf(barsAt(100)));
  });

  test('and keeps it when the price falls again', () => {
    // As the loader does, live bars change the same list.
    const bars = barsAt(80);
    const before = widthOf(bars);
    bars[99] = bar(bars[99]!.time, 95);
    const wide = widthOf(bars);
    expect(wide).toBeLessThan(before);
    for (let i = 100; i < 300; i++) {
      bars.push(bar(start + i * 60_000, 80));
    }
    expect(widthOf(bars)).toBe(wide);
  });
});

// The numbers were recorded with the last commit before panes.
describe('without layers the layout equals stage 1', () => {
  const recorded = (changes: Partial<LayoutInput>) => {
    const { width, height, visible, panes, timeTicks } = layout(changes);
    expect(panes).toHaveLength(1);
    const [{ top, height: paneHeight, range, ticks }] = panes as [(typeof panes)[number]];
    expect([top, paneHeight]).toEqual([0, height]);
    return {
      width,
      height,
      visible,
      range,
      ticks,
      timeTicks: timeTicks.map(({ index, label }) => `${index} ${label}`),
    };
  };

  test('at the last bar', () => {
    expect(recorded({})).toEqual({
      width: 736,
      height: 472,
      visible: { from: 33, to: 119 },
      range: { min: 101.162, max: 108.938 },
      ticks: [102, 103, 104, 105, 106, 107, 108],
      timeTicks: ['45 00:45', '60 01:00', '75 01:15', '90 01:30', '105 01:45', '115 01:55'],
    });
  });

  test('scrolled back on a small chart', () => {
    const view = { barWidth: 3, rightOffset: -40 };
    expect(recorded({ size: { width: 390, height: 300.5 }, view })).toEqual({
      width: 326,
      height: 272.5,
      visible: { from: 0, to: 79 },
      range: { min: 97.971, max: 109.119 },
      ticks: [98, 100, 102, 104, 106, 108],
      timeTicks: ['1 00:01', '30 00:30', '60 01:00'],
    });
  });

  test('scaled by hand to wide labels', () => {
    expect(recorded({ manualRange: { min: 90_000, max: 110_000 } })).toMatchObject({
      width: 712,
      visible: { from: 36, to: 119 },
      range: { min: 90_000, max: 110_000 },
      ticks: [90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110].map((thousands) => thousands * 1000),
    });
  });

  test('without bars, and without room', () => {
    const nothing = { visible: null, range: null, ticks: [], timeTicks: [] };
    expect(recorded({ bars: [] })).toEqual({ width: 744, height: 472, ...nothing });
    expect(recorded({ size: { width: 50, height: 20 } })).toEqual({ width: 0, height: 0, ...nothing });
    expect(recorded({ size: { width: 50, height: 500 } })).toEqual({ width: 0, height: 472, ...nothing });
    expect(recorded({ size: { width: 800, height: 20 } })).toEqual({ width: 744, height: 0, ...nothing });
    // Also when the edge of the plot is in the middle of a bar.
    const view = { barWidth: 8, rightOffset: -20.3 };
    expect(recorded({ size: { width: 50, height: 500 }, view })).toEqual({ width: 0, height: 472, ...nothing });
  });
});

test('a narrow chart without layers gives a price all the room it needs', () => {
  const view = { barWidth: 8, rightOffset: 0 };
  const { width, panes } = layout({
    size: { width: 120, height: 500 },
    view,
    manualRange: { min: 90_000, max: 110_000 },
  });
  expect(width).toBe(120 - 88); // '110,000.00' is 70 wide
  expect(panes[0]!.ticks).toContain(110_000);
});

const span = ({ min, max }: PriceRange) => max - min;

test('a layer widens the automatic price range, a hand-scaled one ignores it', () => {
  const plain = layout();
  const wide = layout(main(layer(50, 60), layer(100, 150)));
  expect(wide.panes[0]!.range).toEqual({ min: 40, max: 160 });
  expect(layout(main(layer(103, 104))).panes[0]!.range).toEqual(plain.panes[0]!.range);

  const manualRange = { min: 90, max: 110 };
  const scaled = layout({ manualRange, ...main(layer(50, 150)) });
  expect(scaled.panes[0]!.range).toEqual(manualRange);
  // What scaling is limited by.
  expect(span(scaled.auto!)).toBeCloseTo(120);
  expect(plain.auto).toEqual(plain.panes[0]!.range);
});

test('a layer range of null, NaN or Infinity is ignored', () => {
  const plain = layout().panes[0]!.range;
  const nothing: Layer = { range: () => null, draw() {} };
  for (const [min, max] of [
    [NaN, NaN],
    [0, NaN],
    [-Infinity, Infinity],
    [0, 1e308],
    [200, 1],
  ] as const) {
    expect(layout(main(layer(min, max))).panes[0]!.range).toEqual(plain);
  }
  expect(layout(main(nothing)).panes[0]!.range).toEqual(plain);
});

test('a narrower plot can bring a price below 0 into view: the last round counts', () => {
  const chosen = { logarithm };
  const inUse = { ...PRICES, logarithm };
  // The label of the last price makes the axis wider than it is in the first round.
  const below0 = (index: number) =>
    generateBars(120).map((bar, i) => ({
      ...bar,
      low: i === index ? -5 : bar.low,
      close: i === 119 ? 1_234_567 : bar.close,
    }));
  const left = layout({ chosen, bars: below0(32) });
  expect([left.width, left.visible!.from, left.scale]).toEqual([696, 38, inUse]);
  expect(left.auto!.min).toBeGreaterThan(90);

  // Only the last bar is in view, and next to a wider axis it would be out of it.
  const bars = below0(119);
  const state = new ViewState(resolveConfig({}).view);
  state.shown = state.view = { barWidth: 8, rightOffset: 92 };
  const measured = () => layout({ chosen, bars, view: state.shown });
  const before = measured();
  expect([before.visible, before.scale]).toEqual([null, inUse]);
  state.fit(before.width, bars.length);
  const { visible, scale, auto, panes } = measured();
  expect([visible!.to, scale]).toEqual([119, { ...PRICES, linearFor: 'AAPL' }]);
  expect([auto!.min < -5, panes[0]!.axis!.logarithm]).toEqual([true, null]);
});

test('no label is cut on an axis that is linear in the first round and logarithmic in the last', () => {
  // Bar 32 is only in the first round. The margin of a logarithm goes much further up.
  const bars = input.bars.map(({ time }, i) => bar(time, i === 32 ? -5 : i % 2 ? 10 : 99_000));
  const config = resolveConfig({ priceAxis: { margin: 0.3 } });
  const {
    width,
    visible,
    scale,
    panes: [main],
  } = layout({ chosen: { logarithm }, bars, config });
  expect([visible!.from > 32, scale.logarithm, main!.range!.max > 1e6]).toEqual([true, logarithm, true]);
  const widths = main!.ticks.map((tick) => main!.format(tick).length * 7);
  expect(Math.max(...widths)).toBeLessThanOrEqual(800 - width - 6);
  expect(main!.ticks).toContain(100_000);
});

describe('extra panes', () => {
  test('lie below each other', () => {
    const { height, panes } = layout({ panes: [{ layers: [] }, { layers: [layer(0, 1)] }, { layers: [] }] });
    expect(panes.map((pane) => [pane.top, pane.height])).toEqual([
      [0, 284],
      [284, 94],
      [378, 94],
    ]);
    expect(height).toBe(472);
  });

  test('the axis is as wide as the widest label of any pane', () => {
    const axis = (...formats: ((value: number) => string)[]) => {
      const extra = formats.map((format) => ({ layers: [], range: { min: 0, max: 100 }, format }));
      return 800 - layout({ panes: [{ layers: [] }, ...extra] }).width;
    };
    expect(axis(String)).toBe(64);
    expect(axis(() => 'x'.repeat(20))).toBe(160);
    expect(
      axis(
        () => 'x'.repeat(10),
        () => 'x'.repeat(20),
        String,
      ),
    ).toBe(160);
    // Only a tick between the ends is that wide.
    expect(axis((value) => (value === 40 ? 'x'.repeat(20) : ''))).toBe(160);
    // The last price is not in this pane.
    expect(axis((value) => (value > 100 ? 'x'.repeat(20) : ''))).toBe(64);
  });

  test('labels of a module leave the candles about half of the chart', () => {
    const format = (value: number) => 'x'.repeat(value ? 1000 : 1);
    const wide = layout({ panes: [{ layers: [] }, { layers: [], range: { min: 0, max: 1 }, format }] });
    const huge = layout(main(layer(0, 1e99)));
    expect([wide.width, huge.width]).toEqual([400, 400]);
    // A type is no different.
    expect(layout({ panes: [{ layers: [], type: { id: 'dots', name: 'Dots', layer: layer(0, 1e99) } }] }).width).toBe(
      400,
    );
    // Only what fits has a label.
    expect([wide.panes[1]!.ticks, huge.panes[0]!.ticks]).toEqual([[0], [0]]);
    // 399 of the 400 pixels are too many next to the padding.
    const close = (value: number) => 'x'.repeat(value ? 57 : 1);
    const cut = layout({ panes: [{ layers: [] }, { layers: [], range: { min: 0, max: 1 }, format: close }] });
    expect([cut.width, cut.panes[1]!.ticks]).toEqual([400, [0]]);
  });

  test('have no range and no ticks while there are no bars', () => {
    const { panes } = layout({
      bars: [],
      panes: [{ layers: [] }, { layers: [layer(0, 1)], range: { min: 0, max: 1 } }],
    });
    for (const pane of panes) {
      expect(pane).toMatchObject({ range: null, ticks: [] });
    }
  });
});

describe('the configuration', () => {
  const configured = (options: Partial<ChartOptions>, changes: Partial<LayoutInput> = {}) =>
    layout({ config: resolveConfig(options), ...changes });

  test('an axis that is off takes no room, and the grid keeps its places', () => {
    const { width, height, panes, timeTicks } = configured({ priceAxis: false, timeAxis: false });
    expect([width, height, panes[0]!.height]).toEqual([800, 500, 500]);
    expect(panes[0]!.ticks.length).toBeGreaterThan(5);
    expect(timeTicks.length).toBeGreaterThan(5);
    // Also with modules, whose labels have to fit on the axis if there is one.
    const extra = [{ layers: [] }, { layers: [], range: { min: 0, max: 1 }, format: () => 'x'.repeat(200) }];
    const wide = configured({ priceAxis: false }, { panes: extra });
    expect([wide.width, wide.height]).toEqual([800, 472]);
    expect(wide.panes[1]!.ticks.length).toBeGreaterThan(0);
  });

  test('minWidth is the width of the axis as long as its labels fit', () => {
    const axis = (minWidth: number) => 800 - configured({ priceAxis: { minWidth } }).width;
    // '108.96' is 42 wide.
    expect([axis(0), axis(30), axis(70), axis(131)]).toEqual([64, 64, 70, 131]);
    expect(800 - configured({ priceAxis: { minWidth: 0 } }, { bars: [] }).width).toBeLessThan(56);
  });

  test('the last price needs room on the axis only for its label', () => {
    const bars = [...generateBars(120), bar(Date.UTC(2026, 0, 2), 1_234_567.89)];
    const at = { bars, view: { barWidth: 8, rightOffset: -5 } };
    const axis = (lastPrice: ChartOptions['lastPrice']) => 800 - configured({ lastPrice }, at).width;
    expect([axis({}), axis({ line: false })]).toEqual([104, 104]);
    expect([axis(false), axis({ label: false })]).toEqual([64, 64]);
  });

  test('a price format makes the axis as wide as its labels, but leaves the candles half of the chart', () => {
    const axis = (format: (price: number) => string) => {
      const { width, panes } = configured({ priceAxis: { format } });
      return [800 - width, panes[0]!.ticks.length > 0];
    };
    expect(axis((price) => `${price.toFixed(2)} USDT`)).toEqual([96, true]);
    // Only one tick is that wide.
    expect(axis((price) => (price === 105 ? 'x'.repeat(20) : 'x'))).toEqual([160, true]);
    expect(axis(() => 'x'.repeat(1000))).toEqual([400, false]);
  });

  test('a price format gets only prices, and one that does not round does not move the axis', () => {
    const bars = generateBars(400).map((bar) => ({ ...bar, close: Math.round(bar.close) }));
    for (const [tickSize, decimals] of [
      [0.01, 2],
      [0.05, 2],
      [0.25, 2],
      [0.00001, 5],
      [1, 0],
    ] as const) {
      const seen = new Set<string>();
      const widths = new Set<number>();
      const format = (price: number) => (seen.add(String(price)), `$${price}`);
      for (let step = 0; step < 60; step++) {
        const view = { barWidth: 8, rightOffset: -step };
        widths.add(800 - configured({ priceAxis: { format } }, { bars, view, tickSize }).width);
      }
      const long = [...seen].filter((price) => (price.split('.')[1] ?? '').length > decimals);
      expect(long, `${tickSize}`).toEqual([]);
      expect([...widths], `${tickSize}`).toEqual([56]);
    }
  });

  describe('own time labels of different lengths', () => {
    // From 9 to 13 characters: only some of them need more room than ours.
    const names = ['Sun', 'Mon', 'Tues', 'Wednes', 'Thurs', 'Fri', 'Satur'];
    const format = (time: number) => `${names[new Date(time).getUTCDay()]}day, ${new Date(time).getUTCDate()}`;
    const bars = generateBars(1000, { step: 86_400_000 });
    const at = (
      rightOffset: number,
      spacing: LabelSpacing,
      timeAxis: ChartOptions['timeAxis'] = { format },
      barWidth = 8,
    ) => {
      const config = resolveConfig({ timeAxis });
      const view = { barWidth, rightOffset };
      return layoutFrame({ ...input, bars, interval: '1D', view, config }, (text) => text.length * 7, spacing);
    };

    test('do not move while the chart is panned over bars that it has shown', () => {
      const spacing = new LabelSpacing();
      const pan = (spacingAt: () => LabelSpacing) => {
        let moved = 0;
        let before = at(0, spacingAt());
        for (let step = 1; step < 600; step++) {
          const after = at(-step, spacingAt());
          const from = Math.max(before.visible!.from, after.visible!.from);
          const to = Math.min(before.visible!.to, after.visible!.to);
          const middle = ({ timeTicks }: typeof after) =>
            timeTicks.filter(({ index }) => index > from && index < to).map(({ index }) => index);
          if (middle(before).join() !== middle(after).join()) {
            moved++;
          }
          before = after;
        }
        return moved;
      };
      pan(() => spacing);
      expect(pan(() => spacing)).toBe(0);
      expect(pan(() => new LabelSpacing())).toBeGreaterThan(0);
    });

    test('get their usual distance again with another format or zoom, and not before', () => {
      const spacing = new LabelSpacing();
      const wide = { format: () => 'x'.repeat(40) };
      const short = { format: () => 'x' };
      const count = (...look: [timeAxis?: ChartOptions['timeAxis'], barWidth?: number]) =>
        at(0, spacing, ...look).timeTicks.length;
      const usual = count(short);
      expect(count(wide)).toBeLessThan(usual);
      expect(count(short)).toBe(usual);
      let length = 40;
      const changing = { format: () => 'x'.repeat(length) };
      const few = count(changing);
      length = 1;
      expect(count(changing)).toBe(few);
      expect(count(changing, 8.1)).toBeGreaterThan(few);
    });
  });

  test('a time format gets the time of the bar, and wide labels stand further apart', () => {
    const seen: unknown[] = [];
    const short = configured({ timeAxis: { format: (...args) => `${seen.push(args)}`.slice(0, 1) } }).timeTicks;
    expect(short.map(({ index }) => index)).toEqual(layout().timeTicks.map(({ index }) => index));
    expect(seen).toEqual(short.map(({ index }) => [input.bars[index]!.time, 'tick']));
    const wide = configured({ timeAxis: { format: (time) => new Date(time).toISOString() } }).timeTicks;
    expect(wide.map(({ label }) => label)).toEqual(
      wide.map(({ index }) => new Date(input.bars[index]!.time).toISOString()),
    );
    expect(wide.length).toBeGreaterThan(1);
    // 24 characters of 7 px.
    wide.slice(1).forEach(({ index }, i) => expect((index - wide[i]!.index) * 8).toBeGreaterThan(24 * 7));
    // One of them is enough.
    const one = configured({
      timeAxis: { format: (time) => 'x'.repeat(time === input.bars[60]!.time ? 24 : 1) },
    }).timeTicks;
    expect(one).toHaveLength(wide.length);
    expect(configured({ timeAxis: { format: () => 'x'.repeat(1e6) } }).timeTicks.length).toBeLessThan(2);
    // Ours keep their places, also in a font that is wide.
    expect(layoutFrame(input, (text) => text.length * 30).timeTicks.map(({ label }) => label)).toContain('01:15');
  });

  test('formats that throw reach the caller, and what is no text becomes one', () => {
    const fail = () => {
      throw new Error('mine');
    };
    expect(() => configured({ priceAxis: { format: fail } })).toThrow('mine');
    expect(() => configured({ timeAxis: { format: fail } })).toThrow('mine');
    const number = ((value: number) => value) as unknown as () => string;
    const { panes, timeTicks } = configured({ priceAxis: { format: number }, timeAxis: { format: number } });
    expect([panes[0]!.format(5), typeof timeTicks[0]!.label]).toEqual(['5', 'string']);
  });
});

describe('an axis in percent', () => {
  const day = 86_400_000;
  /** The texts of the ticks, the width of the axis, and whether each fits. */
  const inPercent = (
    closes: readonly number[],
    changes: Partial<LayoutInput> = {},
    options: Partial<ChartOptions> = {},
  ) => {
    const at = {
      bars: closes.map((close, i) => bar(i * day, close)),
      interval: '1D',
      config: resolveConfig(options),
    } as const;
    const {
      width,
      panes: [main],
    } = layout({ ...at, chosen: { labels: percent }, ...changes });
    const all = changes.size?.width ?? 800;
    return { axis: all - width, ticks: main!.ticks.map(main!.relative?.tick ?? main!.format) };
  };
  const prices = { chosen: LINEAR };

  test('is as narrow as with prices, where that is enough', () => {
    expect([inPercent([93.39, 101.24], prices).axis, inPercent([93.39, 101.24]).axis]).toEqual([64, 64]);
  });

  test('has room for a wide percentage', () => {
    // '+1,210.00%' at the upper end.
    expect([inPercent([1.05, 12.6], prices).axis, inPercent([1.05, 12.6]).axis]).toEqual([56, 88]);
  });

  test('a price format of the page: its texts at the ticks are measured, not those at the ends', () => {
    const seen: number[] = [];
    const format = (price: number) => (seen.push(price), price === 93.39 ? 'x'.repeat(20) : 'x');
    const { axis, ticks } = inPercent([93.39, 101.24], {}, { priceAxis: { format } });
    expect([axis, ticks[0]]).toEqual([160, '0%']);
    // The ends of the range are 92.605 and 102.025, and the last tick is +9%.
    expect([Math.min(...seen), Math.max(...seen)]).toEqual([93.39, 101.8]);
  });

  // The layer takes the bars out of the way: the axis has at most half of the chart.
  const narrow = (width: number, min: number, max: number) => ({
    size: { width, height: 500 },
    view: { barWidth: 8, rightOffset: 0 },
    ...main(layer(min, max)),
  });

  test('a chart 90 px wide: the percentages that fit stay, and none is cut', () => {
    const { axis, ticks } = inPercent([1.05, 12.6], narrow(90, 1.05, 12.6), { priceAxis: { minWidth: 0 } });
    expect([axis, ticks]).toEqual([48, ['0%', '+200%', '+400%', '+600%', '+800%']]);
  });

  test('six digits in a price, four in its percentage: what is written decides', () => {
    const { axis, ticks } = inPercent([640_000, 641_000], narrow(140, 640_000, 641_000), {
      priceAxis: { minWidth: 0 },
    });
    expect([axis, ticks]).toEqual([
      72,
      ['0.00%', '+0.02%', '+0.04%', '+0.06%', '+0.08%', '+0.10%', '+0.12%', '+0.14%', '+0.16%'],
    ]);
  });
});

describe('dates right of the last bar', () => {
  const time = input.bars.at(-1)!.time;
  const future = (index: number) => time + (index - 119) * 60_000;
  const ahead = { panes: [{ layers: [layer(1, 2), { draw() {}, future }] }] };
  const free = { view: { barWidth: 8, rightOffset: 60 } };

  test('are there if a layer can tell them, and say that they are a guess', () => {
    const { timeTicks, visible } = layout({ ...ahead, ...free });
    expect(visible!.to).toBe(119);
    const after = timeTicks.filter(({ index }) => index > 119);
    expect(after.length).toBeGreaterThan(3);
    for (const { index, label } of after) {
      expect(label).toBe(`≈ ${new Date(future(index)).toISOString().slice(11, 16)}`);
    }
    expect(timeTicks.some(({ index, label }) => index <= 119 && label.includes('≈'))).toBe(false);
    expect(layout(free).timeTicks.every(({ index }) => index <= 119)).toBe(true);
  });

  test('in the format of the page too', () => {
    const { timeTicks } = layout({ ...ahead, ...free, config: resolveConfig({ timeAxis: { format: () => 'x' } }) });
    expect([...new Set(timeTicks.map(({ label }) => label))]).toEqual(['x', '≈ x']);
  });

  test('stay at their places while the view moves', () => {
    const seen = new Map<number, string>();
    for (let rightOffset = 0; rightOffset < 90; rightOffset += 7) {
      for (const { index, label } of layout({ ...ahead, view: { barWidth: 8, rightOffset } }).timeTicks) {
        expect(seen.get(index) ?? label).toBe(label);
        seen.set(index, label);
      }
    }
    // None has gone meanwhile either: two are never closer than one distance.
    const places = [...seen.keys()].sort((a, b) => a - b);
    expect(places.every((place, i) => !i || (place - places[i - 1]!) * 8 >= 80)).toBe(true);
  });
});
