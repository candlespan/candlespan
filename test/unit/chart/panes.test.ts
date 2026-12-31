import { describe, expect, test, vi } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { layoutPanes, paneHeights, type PanesInput, type PaneSource } from '../../../src/chart/panes.ts';
import { guardLogarithm } from '../../../src/host/guard-logarithm.ts';
import type { ChartType, Layer } from '../../../src/module-types.ts';
import { PriceAxis, type PriceRange } from '../../../src/scale/price-axis.ts';
import { LINEAR, PRICES } from '../../../src/scale/scale-in-use.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { ChartOptions } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { numbers } from '../../helpers/numbers.ts';

const heights = (total: number, extra: number, panes?: ChartOptions['panes']) =>
  paneHeights(total, extra, resolveConfig({ panes }).panes);

describe('heights', () => {
  test('one pane takes everything', () => {
    expect(heights(500, 0)).toEqual([500]);
    expect(heights(272.5, 0)).toEqual([272.5]);
    expect(heights(0, 0)).toEqual([0]);
  });

  test('two extra panes', () => {
    expect(heights(500, 2)).toEqual([300, 100, 100]);
  });

  test('four extra panes take half at most', () => {
    expect(heights(500, 4)).toEqual([252, 62, 62, 62, 62]);
  });

  test('a tiny chart has no negative height', () => {
    const all = heights(30, 4);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    expect(all.reduce((sum, height) => sum + height)).toBe(30);
    expect(heights(0, 2)).toEqual([0, 0, 0]);
  });

  test('are those of stage 1 for every size', () => {
    for (let total = 0; total < 1500; total += 0.5) {
      for (const extra of [1, 2, 3, 4, 7]) {
        const each = Math.floor(total / Math.max(5, 2 * extra));
        if (heights(total, extra)[1] !== each) {
          expect.fail(`${total} px, ${extra} panes: not ${each}`);
        }
      }
    }
  });

  test('follow the shares, and all together stay below the largest', () => {
    expect(heights(500, 1, { height: 0.4 })).toEqual([300, 200]);
    expect(heights(500, 2, { height: 0.4 })).toEqual([250, 125, 125]);
    expect(heights(500, 2, { height: 0.4, maxHeight: 0.8 })).toEqual([100, 200, 200]);
    expect(heights(500, 3, { maxHeight: 0.3 })).toEqual([350, 50, 50, 50]);
    expect(heights(500, 1, { maxHeight: 0.1 })).toEqual([450, 50]);
  });
});

const layer = (range: unknown): Layer => ({ range: () => range as PriceRange | null, draw() {} });

/** Without a module that has chosen a scale. */
const unchosen = { chosen: LINEAR, picked: null, symbolName: 'AAPL', before: PRICES };

/** The extra pane below ten bars at 100. */
function extra(source: Partial<PaneSource>, tickSize = 0.01, options: Partial<ChartOptions> = {}) {
  const input = {
    bars: Array.from({ length: 10 }, (_, i) => bar(i, 100)),
    panes: [{ layers: [] }, { layers: [], ...source }],
    manualRange: null,
    held: null,
    tickSize,
    language: { locale: 'en-US' },
    config: resolveConfig(options),
    ...unchosen,
  };
  const { panes } = layoutPanes(input, 500, { from: 2, to: 9 });
  expect(panes).toHaveLength(2);
  return { ...panes[1]!, range: panes[1]!.axis?.range ?? null };
}

describe('an extra pane', () => {
  test('covers all its layers with a margin of 10%, for the visible bars', () => {
    const asked: number[][] = [];
    const spy: Layer = {
      range(from, to) {
        asked.push([from, to]);
        return { min: 0, max: 5 };
      },
      draw() {},
    };
    const pane = extra({ layers: [spy, layer({ min: -5, max: 2 }), layer(null), { draw() {} }] });
    expect(pane).toMatchObject({ top: 400, height: 100, range: { min: -6, max: 6 } });
    expect(pane.ticks.length).toBeGreaterThan(1);
    expect(asked).toEqual([[2, 9]]);
  });

  test('without any value has no range and no ticks', () => {
    for (const range of [null, undefined, { min: NaN, max: NaN }, { min: Infinity, max: -Infinity }]) {
      expect(extra({ layers: [layer(range)] })).toMatchObject({ range: null, ticks: [] });
    }
    expect(extra({})).toMatchObject({ range: null, ticks: [] });
  });

  test('ignores what cannot be an axis and keeps the rest', () => {
    const good = layer({ min: 0, max: 10 });
    for (const bad of [
      { min: NaN, max: 1 },
      { min: 0, max: Infinity },
      { min: -Infinity, max: 0 },
      { min: 1000, max: -1000 },
      { min: -20, max: -50 },
      { min: null, max: null },
      { min: -1e308, max: 1e308 },
      {},
    ]) {
      expect(extra({ layers: [layer(bad), good] }).range).toEqual({ min: -1, max: 11 });
    }
  });

  test('a fixed range of 0 to 100 stays exactly that', () => {
    const pane = extra({ range: { min: 0, max: 100 }, layers: [layer({ min: -500, max: 500 })] });
    expect(pane.range).toEqual({ min: 0, max: 100 });
    expect(pane.ticks).toEqual([0, 20, 40, 60, 80, 100]);
  });

  test('a range without a max begins there, and the layers say where it ends', () => {
    const from = (min: number, range: unknown) =>
      extra({ range: { min }, format: String, layers: [layer(range)] }).range;
    expect(from(0, { min: 0, max: 10 })).toEqual({ min: 0, max: 11 });
    expect(from(0, { min: 5, max: 10 })).toEqual({ min: 0, max: 11 });
    expect(from(0, { min: -5, max: 10 })).toEqual({ min: 0, max: 11 });
    // All of it is below: an axis nevertheless, and it begins where it was told to.
    for (const max of [0, -3]) {
      expect(from(0, { min: -5, max })).toEqual({ min: 0, max: 1 });
    }
    expect(from(0, null)).toBeNull();
  });

  test('a fixed range that cannot be an axis does not count', () => {
    for (const range of [
      { min: 5, max: 5 },
      { min: 100, max: 0 },
      { min: 0, max: NaN },
    ]) {
      expect(extra({ range, layers: [layer({ min: 0, max: 10 })] }).range).toEqual({ min: -1, max: 11 });
    }
  });

  test.each([0, 58.3, -7, 1e-8, 1e12])('a flat value of %d gets room on both sides', (value) => {
    for (const format of [undefined, String]) {
      const { range, ticks } = extra({ format, layers: [layer({ min: value, max: value })] });
      expect(range!.min).toBeLessThan(value);
      expect(range!.max).toBeGreaterThan(value);
      expect(ticks.length).toBeGreaterThan(0);
      expect(new Set(ticks).size).toBe(ticks.length);
    }
  });

  test('the room around a flat value is a tenth of it, or ten steps of its label', () => {
    const range = (min: number, max = min) => extra({ layers: [layer({ min, max })] }).range!;
    for (const [value, room] of [
      [50, 5],
      [-50, 5],
      [0, 0.001],
    ] as const) {
      expect(range(value).min).toBeCloseTo(value - room, 10);
      expect(range(value).max).toBeCloseTo(value + room, 10);
    }
    // Less than half a step of the label is flat, one step is not.
    expect(range(1, 1.00004).max).toBeCloseTo(1.10004, 3);
    expect(range(1, 1.0001).max).toBeCloseTo(1.00011, 10);
  });

  test('has the price format with two more decimals, or its own', () => {
    expect(extra({}).format(1.23456)).toBe('1.2346');
    expect(extra({}, 1).format(1.23456)).toBe('1.23');
    expect(extra({}, 100).format(1.23456)).toBe('1.23');
    expect(extra({}, 1e-8).format(1e-10)).toBe('0.0000000001');
    expect(extra({ format: (value) => `${value} %` }).format(5)).toBe('5 %');
  });

  test('volumes next to tiny prices have round ticks', () => {
    const volume = layer({ min: 0, max: 1e12 });
    for (const format of [undefined, String]) {
      expect(extra({ format, layers: [volume] }, 1e-8).ticks).toEqual([0, 5e11, 1e12]);
    }
  });

  test('a label that its format gives to several ticks is there once', () => {
    const pane = (format: (value: number) => string) => extra({ format, range: { min: 1000, max: 1400 } });
    expect(pane(String).ticks).toEqual([1000, 1100, 1200, 1300, 1400]);
    const rounded = pane((value) => `${Math.floor(value / 200) / 5}K`);
    expect(rounded.ticks).toEqual([1000, 1200, 1400]);
    expect(rounded.ticks.map((tick) => rounded.format(tick))).toEqual(['1K', '1.2K', '1.4K']);
    expect(pane(() => 'same').ticks).toEqual([1000]);
  });

  test('ticks of its own format can be finer than the price', () => {
    const tiny = layer({ min: 0, max: 5e-12 });
    expect(extra({ format: String, layers: [tiny] }, 0.01).ticks).toEqual([0, 2e-12, 4e-12]);
  });
});

describe('a held scale', () => {
  const [one, own] = [layer(null), layer({ min: 0, max: 1 })];
  const laidOut = (changes: Partial<PanesInput>) => {
    const input = {
      bars: [{ ...bar(0, 100), high: 200 }],
      panes: [{ layers: [one] }, { layers: [own] }, { layers: [], range: { min: 0, max: 9 } }],
      manualRange: null,
      held: null,
      tickSize: 0.01,
      language: { locale: 'en-US' },
      config: resolveConfig({ priceAxis: { margin: 0 } }),
      ...unchosen,
    };
    return layoutPanes({ ...input, ...changes }, 500, { from: 0, to: 0 });
  };
  const ranges = (changes: Partial<PanesInput>) => {
    const { auto, panes } = laidOut(changes);
    return { auto, ranges: panes.map(({ axis }) => axis?.range ?? null) };
  };
  const usual = ranges({});
  const range = { min: 90, max: 110 };
  const axis = new PriceAxis(range, 300);

  test('goes before the manual and the automatic one, in both kinds of panes', () => {
    expect(usual.ranges[0]).toEqual({ min: 100, max: 200 });
    for (const manualRange of [null, { min: 1, max: 2 }]) {
      // What the prices want is still known, for a scale by hand after that.
      expect(ranges({ manualRange, held: { layer: one, axis } })).toEqual({
        ...usual,
        ranges: [range, ...usual.ranges.slice(1)],
      });
      const main = manualRange ?? usual.ranges[0];
      expect(ranges({ manualRange, held: { layer: own, axis } }).ranges).toEqual([main, range, usual.ranges[2]]);
    }
  });

  test('every axis is as high as its pane, whichever range it has', () => {
    for (const changes of [
      {},
      { manualRange: range },
      { held: { layer: one, axis } },
      { held: { layer: own, axis } },
    ]) {
      const { panes } = laidOut(changes);
      expect(panes.map((pane) => pane.axis!.height)).toEqual(panes.map((pane) => pane.height));
    }
  });

  test('a held scale fits a pane that has another height now', () => {
    const input = {
      ...unchosen,
      bars: [bar(0, 100)],
      panes: [{ layers: [one] }],
      manualRange: null,
      tickSize: 0.01,
      language: { locale: 'en-US' },
    };
    const held = { layer: one, axis };
    const [main] = layoutPanes({ ...input, held, config: resolveConfig({}) }, 200, { from: 0, to: 0 }).panes;
    expect([main!.axis!.range, main!.axis!.height, main!.axis!.y(100)]).toEqual([range, 200, 100]);
  });

  test('without a layer it holds the main pane and no other, also when all layers have gone', () => {
    const { ranges: held } = ranges({ held: { layer: null, axis } });
    expect(held).toEqual([range, ...usual.ranges.slice(1)]);
    expect(ranges({ panes: [{ layers: [] }], held: { layer: null, axis } }).ranges).toEqual([range]);
  });

  test('of a layer that no pane has holds nothing', () => {
    expect(ranges({ held: { layer: layer(null), axis } })).toEqual(usual);
  });

  test('shows no price while there is no bar', () => {
    const panes = [{ layers: [one] }, { layers: [own] }];
    const input = { ...unchosen, bars: [], panes, manualRange: null, tickSize: 0.01, language: { locale: 'en-US' } };
    for (const held of [one, own].map((each) => ({ layer: each, axis }))) {
      const { panes } = layoutPanes({ ...input, held, config: resolveConfig({}) }, 500, null);
      expect(panes.map((pane) => pane.axis)).toEqual([null, null]);
    }
  });
});

describe('a price format that rounds', () => {
  const ticks = (from: number, to: number, format: (price: number) => string) => {
    const input = {
      bars: [{ ...bar(0, from), high: to, low: from }],
      panes: [{ layers: [] }],
      ...unchosen,
      manualRange: null,
      held: null,
      tickSize: 0.01,
      language: { locale: 'en-US' },
      config: resolveConfig({ priceAxis: { format, margin: 0 } }),
    };
    const [main] = layoutPanes(input, 372, { from: 0, to: 0 }).panes;
    return main!.ticks.map((tick) => [tick, main!.format(tick)]);
  };

  test('writes every label once, at the price that it names', () => {
    const euros = (price: number) => `€${Math.round(price)}`;
    expect(ticks(90.5, 91.9, euros)).toEqual([[91, '€91']]);
    expect(ticks(89.7, 93.3, euros)).toEqual([
      [90, '€90'],
      [91, '€91'],
      [92, '€92'],
      [93, '€93'],
    ]);
    const thousands = (price: number) => `${(price / 1000).toFixed(1)}K`;
    expect(ticks(47_010, 47_390, thousands)).toEqual([
      [47_100, '47.1K'],
      [47_200, '47.2K'],
      [47_300, '47.3K'],
    ]);
    // Two that round to labels of their own by chance: 91.4 and 91.5 are no euro apart.
    expect(ticks(91.37, 91.5, euros)).toEqual([[91.4, '€91']]);
    expect(ticks(90.74, 91.67, euros)).toEqual([[91, '€91']]);
  });

  test.each<[string, (price: number) => string, (label: string) => number]>([
    ['whole euros', (price) => `€${Math.round(price)}`, (label) => Number(label.slice(1))],
    // The halves of toFixed fall to either side: 47.15 is 47.1 and 47.25 is 47.3.
    ['thousands', (price) => `${(price / 1000).toFixed(1)}K`, (label) => Number(label.slice(0, -1)) * 1000],
    ['down to thousands', (price) => `${Math.floor(price / 1000)}K`, (label) => Number(label.slice(0, -1)) * 1000],
  ])('of two labels or more none is rounded, whatever is in view: %s', (_, format, priceOf) => {
    const next = numbers(5);
    const wrong: unknown[] = [];
    for (let i = 0; i < 2000; i++) {
      const from = next(9_000, 9_000_000) / 100;
      const labels = ticks(from, from * (1 + 10 ** (-next(100, 400) / 100)), format);
      const off = labels.filter(([tick, label]) => Math.abs(priceOf(`${label}`) - Number(tick)) > 1e-6);
      // One alone says nothing about how large a move is.
      if (labels.length > 1 && off.length) {
        wrong.push(labels);
      }
    }
    expect(wrong).toEqual([]);
  });

  test('is not asked for a price on the other side of 0, which it may not know', () => {
    const digits = (price: number) => price.toFixed(Math.max(0, 2 - Math.floor(Math.log10(price))));
    expect(() => digits(0)).toThrow(RangeError);
    expect(ticks(0.9, 4.1, digits).map(([tick]) => tick)).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4]);
    expect(ticks(0.9, 9.1, digits).map(([tick]) => tick)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test('leaves one label where all prices are written alike', () => {
    expect(ticks(47_089.2, 47_098.8, (price) => `${(price / 1000).toFixed(1)}K`)).toEqual([[47_090, '47.1K']]);
    expect(ticks(101.1, 101.4, () => 'x')).toHaveLength(1);
  });

  test('leaves all ticks, and so their grid lines, to a format that writes nothing', () => {
    const usual = ticks(90.5, 91.9, String).map(([tick]) => tick);
    expect(ticks(90.5, 91.9, () => '').map(([tick]) => tick)).toEqual(usual);
    // The same goes for some of them.
    const whole = (price: number) => (Number.isInteger(price) ? `${price}` : '');
    expect(ticks(90.5, 91.9, whole).map(([tick]) => tick)).toEqual(usual);
  });

  test('leaves all ticks to a format that does not', () => {
    const usual = ticks(90.5, 91.9, (price) => price.toFixed(2));
    expect(usual.length).toBeGreaterThan(5);
    expect(ticks(90.5, 91.9, String).map(([tick]) => tick)).toEqual(usual.map(([tick]) => tick));
  });
});

test('the range of a type counts in the main pane', () => {
  const range = (layers: Layer[], type?: ChartType) => {
    const input = {
      bars: [bar(0, 90), bar(1, 110)],
      panes: [{ layers, type }],
      ...unchosen,
      manualRange: null,
      held: null,
      tickSize: 0.01,
      language: { locale: 'en-US' },
      config: resolveConfig({}),
    };
    return layoutPanes(input, 500, { from: 0, to: 1 }).panes[0]!.axis!.range;
  };
  const type = (range: unknown) => ({ id: 'dots', name: 'Dots', layer: layer(range) });
  expect(range([], type({ min: 80, max: 120 }))).toEqual({ min: 76, max: 124 });
  expect(range([layer({ min: 95, max: 130 })], type({ min: 80, max: 120 }))).toEqual({ min: 75, max: 135 });
  expect(range([], type(null))).toEqual(range([]));
});

test('the format of the page is for the prices, and not for the panes of modules', () => {
  const input = {
    bars: [bar(0, 100), bar(1, 101)],
    panes: [{ layers: [] }, { layers: [layer({ min: 0, max: 1 })] }],
    ...unchosen,
    manualRange: null,
    held: null,
    tickSize: 0.01,
    language: { locale: 'en-US' },
    config: resolveConfig({ priceAxis: { format: (price) => `${price} $`, margin: 0.5 } }),
  };
  const [main, own] = layoutPanes(input, 500, { from: 0, to: 1 }).panes;
  expect([main!.format(5), own!.format(5)]).toEqual(['5 $', '5.0000']);
  // The same goes for the margin.
  expect([main!.axis!.range, own!.axis!.range]).toEqual([
    { min: 99.5, max: 101.5 },
    { min: -0.1, max: 1.1 },
  ]);
  const without = layoutPanes({ ...input, config: resolveConfig({ priceAxis: false }) }, 500, { from: 0, to: 1 })
    .panes[0]!;
  expect([without.axis!.range, without.format(5)]).toEqual([{ min: 99.9, max: 101.1 }, '5.00']);
});

describe('a logarithm on the main pane', () => {
  const main = layer(null);
  const input = {
    bars: [{ ...bar(0, 100), low: 90, high: 110 }, bar(1, -5)],
    chosen: { logarithm },
    picked: null,
    symbolName: 'WTI',
    before: PRICES,
    manualRange: null,
    held: null,
    tickSize: 0.01,
    language: { locale: 'en-US' },
    config: resolveConfig({ priceAxis: { margin: 0.1 } }),
    panes: [{ layers: [main] }],
  };
  const laidOut = (changes: Partial<PanesInput> = {}, to = 0) =>
    layoutPanes({ ...input, ...changes }, 200, { from: 0, to });
  const withLayers = (...ranges: PriceRange[]) => laidOut({ panes: [{ layers: ranges.map(layer) }] });
  const expectRange = (range: PriceRange | null, { min, max }: PriceRange) => {
    expect(range!.min).toBeCloseTo(min, 9);
    expect(range!.max).toBeCloseTo(max, 9);
  };
  const inUse = { ...PRICES, logarithm };
  const none = PRICES;
  const linear = laidOut({ chosen: LINEAR });

  test('is on its axis, and the range has its margin', () => {
    const {
      scale,
      auto,
      panes: [only],
    } = laidOut();
    expect(scale).toEqual(inUse);
    expect(only!.axis!.logarithm).toBe(logarithm);
    expectRange(auto, { min: 90 / (11 / 9) ** 0.1, max: 110 * (11 / 9) ** 0.1 });
    expect([only!.axis!.range, only!.axis!.height]).toEqual([auto, 200]);
    expect([linear.scale, linear.panes[0]!.axis!.logarithm]).toEqual([none, null]);
  });

  test('a price at or below 0 in view: linear, and for whom', () => {
    const {
      scale,
      auto,
      panes: [only],
    } = laidOut({}, 1);
    expect([scale, only!.axis!.logarithm]).toEqual([{ ...PRICES, linearFor: 'WTI' }, null]);
    expect(auto).toEqual({ min: -16.5, max: 121.5 });
  });

  test('every visible bar is inside the pane, also with prices below a tick', () => {
    const linearFor = (...closes: number[]) => {
      const bars = closes.map((close, i) => bar(i, close));
      const {
        scale,
        panes: [only],
      } = laidOut({ bars }, bars.length - 1);
      for (const y of closes.map((close) => only!.axis!.y(close))) {
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(200);
      }
      return scale.linearFor;
    };
    expect(linearFor(0.001, 0.002, 0.003, 0.004)).toBe('WTI');
    expect(linearFor(0.0021, 0.0035, 0.006, 0.02, 0.4, 7, 60, 100)).toBe('WTI');
    expect(linearFor(0.0051, 0.02, 100)).toBe(null);
  });

  test('a layer below 0 leaves the logarithm alone, and what it wants above 0 counts', () => {
    const below = withLayers({ min: -5, max: 120 });
    expect(below.scale).toEqual(inUse);
    expectRange(below.auto, { min: 87.44774920767664, max: 123.5023210757712 });
    expectRange(withLayers({ min: -5, max: 120 }, { min: 3, max: 4 }).auto, {
      min: 2.0745086765437173,
      max: 173.53506595103093,
    });
    expectRange(withLayers({ min: 0, max: 120 }).auto, below.auto!);
  });

  test('a layer with nothing above 0 is left out', () => {
    for (const max of [-1, 0]) {
      expect(withLayers({ min: -20, max })).toMatchObject({ scale: inUse, auto: laidOut().auto });
    }
  });

  test('an end of a layer between 0 and about half a tick, which rounds to 0, does not count either', () => {
    expect(withLayers({ min: 0.004, max: 120 }).auto).toEqual(withLayers({ min: 0, max: 120 }).auto);
    expect(withLayers({ min: 0.001, max: 0.005 }).auto).toEqual(laidOut().auto);
    expect(withLayers({ min: 0.0051, max: 120 }).auto!.min).toBeCloseTo(0.0051, 9);
  });

  test('extra panes stay linear', () => {
    const own = [{ layers: [layer({ min: -5, max: 5 })] }, { layers: [], range: { min: 1, max: 9 } }];
    const { panes } = laidOut({ panes: [{ layers: [main] }, ...own] });
    expect(panes.map(({ axis }) => axis!.logarithm)).toEqual([logarithm, null, null]);
    expect(panes[1]!.axis!.range).toEqual({ min: -6, max: 6 });
  });

  test('a range by hand below 0 does not count on a logarithm, one above 0 does', () => {
    const range = (manualRange: PriceRange, changes: Partial<PanesInput> = {}) =>
      laidOut({ manualRange, ...changes }).panes[0]!.axis!.range;
    expect(range({ min: -5, max: 20 })).toEqual(laidOut().auto);
    expect(range({ min: 5, max: 20 })).toEqual({ min: 5, max: 20 });
    expect(range({ min: -5, max: 20 }, { chosen: LINEAR })).toEqual({ min: -5, max: 20 });
  });

  test('a held axis keeps its scale and its range, whatever arrives', () => {
    const range = { min: 80, max: 120 };
    const held = { layer: main, axis: new PriceAxis(range, 300, logarithm) };
    for (const changes of [{}, { chosen: LINEAR }, { manualRange: { min: 1, max: 2 } }]) {
      const {
        scale,
        auto,
        panes: [only],
      } = laidOut({ held, ...changes }, 1);
      expect([scale, auto]).toEqual([inUse, range]);
      expect(only!.axis).toEqual(new PriceAxis(range, 200, logarithm));
    }
    // One that began on a linear axis, for a price that is out of view by now.
    const before = { layer: main, axis: new PriceAxis(range, 300) };
    const {
      scale,
      panes: [only],
    } = laidOut({ held: before, before: { ...PRICES, linearFor: 'WTI' } });
    expect([scale, only!.axis]).toEqual([{ ...PRICES, linearFor: 'WTI' }, new PriceAxis(range, 200)]);
  });

  test('a logarithm without places counts as none', () => {
    const broken = [() => NaN, () => Infinity, (price: number) => -price].map((to) => ({ ...logarithm, to }));
    for (const chosen of broken.map((logarithm) => ({ logarithm }))) {
      const {
        scale,
        auto,
        panes: [only],
      } = laidOut({ chosen });
      expect([scale, auto, only!.axis]).toEqual([none, linear.auto, linear.panes[0]!.axis]);
      expect(only!.ticks.length).toBeGreaterThan(1);
      const range = { min: 80, max: 120 };
      const held = laidOut({ held: { layer: main, axis: new PriceAxis(range, 300, chosen.logarithm) } });
      expect([held.scale, held.panes[0]!.axis]).toEqual([none, new PriceAxis(range, 200)]);
    }
  });

  test('a logarithm that fails when it is asked for its ticks counts as none, in the same layout', () => {
    const throws = () => {
      throw new Error('boom');
    };
    const manualRange = { min: 80, max: 120 };
    for (const changes of [{}, { manualRange }]) {
      const causes: unknown[] = [];
      const chosen = { logarithm: guardLogarithm({ ...logarithm, ticks: throws }, (cause) => causes.push(cause)) };
      const {
        scale,
        auto,
        panes: [only],
      } = laidOut({ chosen, ...changes });
      const {
        panes: [own],
      } = laidOut({ chosen: LINEAR, ...changes });
      expect([scale, auto, only!.axis, only!.ticks]).toEqual([none, linear.auto, own!.axis, own!.ticks]);
      expect([only!.ticks.length > 1, causes.length]).toEqual([true, 1]);
    }
  });

  test('a range without places is not handed to ticks, where a loop over it might not end', () => {
    const ticks = vi.fn(() => []);
    laidOut({ chosen: { logarithm: { ...logarithm, from: () => Infinity, ticks } } });
    expect(ticks).not.toHaveBeenCalled();
  });

  test('leaves one label where no tick is far enough from the next one', () => {
    const {
      panes: [only],
    } = laidOut({
      bars: [{ ...bar(0, 2400), high: 3460 }],
      config: resolveConfig({ priceAxis: { format: (price) => `${Math.floor(price / 1000)}K`, margin: 0 } }),
    });
    // Not 2500 and 3000 as 2K and 3K.
    expect(only!.ticks).toEqual([2500]);
  });

  test('labels that are alike end for a logarithm that ignores the spacing', () => {
    const ticks = vi.fn(() => [1, 1.001, 1.002]);
    const { panes } = laidOut({
      bars: [{ ...bar(0, 1), low: 0.5, high: 2 }],
      chosen: { logarithm: { ...logarithm, ticks } },
      config: resolveConfig({ priceAxis: { format: (price) => price.toFixed(0) } }),
    });
    expect([panes[0]!.ticks, ticks.mock.calls.length]).toEqual([[1], 5]);
  });
});
