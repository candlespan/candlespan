import { describe, expect, test } from 'vitest';
import { resolveConfig } from '../../../src/chart/config.ts';
import { DrawList } from '../../../src/render/draw-list.ts';
import { candleWidths } from '../../../src/render/candles.ts';
import { buildScene, type DrawLayers, type SceneInput, type ScenePane } from '../../../src/render/scene.ts';
import { createPainter } from '../../../src/render/pane-painter.ts';
import { STALE_RGBA } from '../../../src/render/theme.ts';
import { autoRange, PriceAxis, type PriceRange } from '../../../src/scale/price-axis.ts';
import { visibleRange, xOfIndex } from '../../../src/scale/view.ts';
import { logarithm } from '../../../src/scales/logarithm.ts';
import type { Logarithm } from '../../../src/module-types.ts';
import type { Bar, ChartOptions } from '../../../src/types.ts';
import { drawnRects } from '../../helpers/drawn.ts';
import { randomSource } from '../../helpers/markets.ts';

const colors = { grid: 1, up: 2, down: 3, text: 4 };
const candle = (open: number, high: number, low: number, close: number): Bar => ({ time: 0, open, high, low, close });

/** Filled candles and both directions of the grid: outlines have tests of their own, in candles.test.ts. */
const configOf = ({ candles, grid = { vertical: true }, ...options }: Partial<ChartOptions>) =>
  resolveConfig({ ...options, grid, candles: { hollow: false, ...candles } });

type Pane = Omit<ScenePane, 'axis'> & { range: PriceRange | null; logarithm?: Logarithm | undefined };
type Overrides = Partial<Omit<SceneInput, 'panes'> & Pick<Pane, 'range' | 'ticks' | 'logarithm'> & { extra: Pane[] }>;

/** A main pane of 100 by 100, and what is passed as `extra` below it. */
function build(list: DrawList, given: Overrides, layers: DrawLayers, type?: () => void) {
  const { range = { min: 0, max: 100 }, ticks = [], logarithm, extra = [], ...overrides } = given;
  const bars = overrides.bars ?? [candle(40, 80, 20, 60)];
  const input = {
    width: 100,
    dpr: 1,
    bars,
    visible: { from: 0, to: bars.length - 1 },
    view: { barWidth: 8, rightOffset: 5 },
    panes: [{ top: 0, height: 100, range, ticks, logarithm }, ...extra].map(({ range, logarithm, ...pane }) => ({
      ...pane,
      axis: range && new PriceAxis(range, pane.height, logarithm),
    })),
    timeTicks: [],
    colors,
    stale: false,
    config: configOf({}),
    ...overrides,
  };
  buildScene(list, input, layers, type);
  return drawnRects(list);
}

const scene = (overrides: Overrides = {}) => build(new DrawList(), overrides, () => {});

describe('candle widths', () => {
  test.each([
    [1, 1, 5],
    [1.5, 1, 7],
    [2, 2, 10],
    [3, 3, 15],
  ])('dpr %d: wick %d, body %d, wick centered', (dpr, wickWidth, bodyWidth) => {
    const [wick, body] = scene({ dpr });
    expect(wick!.w).toBe(wickWidth);
    expect(body!.w).toBe(bodyWidth);
    expect(wick!.x - body!.x).toBe(body!.x + body!.w - (wick!.x + wick!.w));
    for (const value of [wick!.x, wick!.y, wick!.h, body!.x, body!.y, body!.h]) {
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  test.each([1, 1.5, 2, 3])('dpr %d: the body is never narrower than the wick', (dpr) => {
    const [wick, body] = scene({ dpr, view: { barWidth: 3 / dpr, rightOffset: 5 } });
    expect(body!.w).toBeGreaterThanOrEqual(wick!.w);
  });

  test.each([1, 1.5, 2, 3])('dpr %d: only the wick below 3 device pixels per bar', (dpr) => {
    // A falling bar keeps the last-price line at 60, away from the body top at 40.
    const thin = scene({ dpr, bars: [candle(60, 80, 20, 40)], view: { barWidth: 2.9 / dpr, rightOffset: 5 } });
    expect(thin.filter((rect) => rect.y === 20 * dpr)).toHaveLength(1);
    expect(thin.filter((rect) => rect.y === 40 * dpr)).toHaveLength(0);
    const enough = scene({ dpr, bars: [candle(60, 80, 20, 40)], view: { barWidth: 3 / dpr, rightOffset: 5 } });
    expect(enough.filter((rect) => rect.y === 40 * dpr)).toHaveLength(1);
  });
});

test.each([1, 2, 3])(
  'dpr %d: a candle stands on its bar, the wick from high to low and the body from open to close',
  (dpr) => {
    // The bar is 8 wide with 5.5 bars of room to its right, so its middle is at 56.
    for (const [open, close, color] of [
      [40, 60, colors.up],
      [60, 40, colors.down],
    ] as const) {
      const [wick, body] = scene({ dpr, bars: [candle(open, 80, 20, close)] });
      expect(wick).toMatchObject({ y: 20 * dpr, h: 60 * dpr, color });
      expect(body).toMatchObject({ y: 40 * dpr, h: 20 * dpr, color });
      expect(Math.abs(wick!.x + wick!.w / 2 - 56 * dpr)).toBeLessThanOrEqual(0.5);
    }
  },
);

test('a flat body is one pixel high and counts as up', () => {
  const [wick, body] = scene({ bars: [candle(50, 50, 50, 50)] });
  expect([wick!.h, body!.h]).toEqual([1, 1]);
  expect([wick!.color, body!.color]).toEqual([colors.up, colors.up]);
});

describe.each([1, 1.5, 2])('dpr %d: a price at the edge of the pane', (dpr) => {
  const height = 100 * dpr;
  const range = { min: 20, max: 80 };
  const flat = (price: number) => scene({ dpr, bars: [candle(price, price, price, price)], range });

  test('is drawn whole, the lowest as well as the highest one', () => {
    for (const [price, bottom] of [
      [20, height],
      [20.001, height],
      [80, 0],
    ] as const) {
      const [wick, body, ...line] = flat(price);
      const edge = ({ y, h }: { y: number; h: number }) => (bottom ? y + h : y);
      expect([wick!.h, body!.h, edge(wick!), edge(body!)]).toEqual([1, 1, bottom, bottom]);
      expect(line).toHaveLength(1);
      for (const dash of line) {
        expect([dash.h, edge(dash)]).toEqual([Math.floor(dpr), bottom]);
      }
    }
  });

  test('is not drawn beyond it, and a candle that is cut by it stays in place', () => {
    for (const price of [19.9, 0, 82, 500]) {
      expect(flat(price)).toEqual([]);
    }
    const [wick, body] = scene({ dpr, bars: [candle(10, 60, 5, 40)], range, config: configOf({ lastPrice: false }) });
    expect([wick, body].map((rect) => [rect!.y, rect!.y + rect!.h])).toEqual([
      [Math.round((100 / 3) * dpr), height],
      [Math.round((200 / 3) * dpr), height],
    ]);
  });
});

describe('on a logarithm', () => {
  const range = { min: 1, max: 100 };

  test('a candle that reaches below 0 goes on to the edge', () => {
    const [wick, body, ...line] = scene({ bars: [candle(10, 10, -5, 0)], range, logarithm });
    // Of a last price at or below 0 nothing is in the pane, as of one below any range.
    expect(line).toEqual([]);
    for (const { y, h } of [wick!, body!]) {
      expect([y, y + h]).toEqual([50, 100]);
    }
    // As docs/modules.md tells the author of a module.
    const list = new DrawList();
    const { height, y } = { height: 100, y: (price: number) => new PriceAxis(range, 100, logarithm).y(price) };
    const at = (price: number) => (Number.isNaN(y(price)) ? height + 1 : y(price));
    createPainter(list, { top: 0, width: 100, height, dpr: 1 }, Number).rect(0, at(10), 1, at(-5) - at(10), '1');
    expect(drawnRects(list)).toMatchObject([{ y: 50, h: 50 }]);
    expect(scene({ bars: [candle(-1, 0, -5, -3)], range, logarithm })).toEqual([]);
  });
});

test('a falling bar has the down color', () => {
  expect(scene({ bars: [candle(60, 80, 20, 40)] })[0]!.color).toBe(colors.down);
});

describe('the line of the last price', () => {
  type Last = Exclude<ChartOptions['lastPrice'], false>;
  const lineOf = (lastPrice: Last, overrides: Overrides = {}) =>
    scene({ ...overrides, config: configOf({ lastPrice }) }).slice(2);

  test.each([1, 2])('dpr %d: short from the edge of the body to the axis, full through the plot', (dpr) => {
    const [, body] = scene({ dpr });
    const end = body!.x + body!.w;
    const place = { y: 40 * dpr, h: dpr, color: colors.text };
    expect(lineOf({}, { dpr })).toMatchObject([{ x: end, w: 100 * dpr - end, ...place }]);
    expect(lineOf({ line: 'full' }, { dpr })).toMatchObject([{ x: 0, w: 100 * dpr, ...place }]);
    expect(lineOf({ line: false }, { dpr })).toEqual([]);
  });

  test('without its bar there is no short one, a full one stays', () => {
    const bars = Array.from({ length: 40 }, () => candle(40, 80, 20, 60));
    const lines = (line: 'short' | 'full') => {
      const view = { barWidth: 8, rightOffset: -20 };
      const config = configOf({ lastPrice: { line } });
      return scene({ bars, view, visible: visibleRange(view, 100, 40), config }).filter(
        ({ color }) => color === colors.text,
      ).length;
    };
    expect([lines('short'), lines('full')]).toEqual([0, 1]);
  });

  test('its color is that of the text, or on request that of the last candle, and gray when stale', () => {
    const color = (last: Last, open: number, close: number, stale = false) =>
      lineOf(last, { bars: [candle(open, 80, 20, close)], stale })[0]!.color;
    expect([color({}, 40, 60), color({}, 60, 40)]).toEqual([colors.text, colors.text]);
    const byDirection = (
      [
        [40, 60],
        [50, 50],
        [60, 40],
      ] as const
    ).map(([from, to]) => color({ color: 'direction' }, from, to));
    expect(byDirection).toEqual([colors.up, colors.up, colors.down]);
    expect([color({}, 40, 60, true), color({ color: 'direction' }, 40, 60, true)]).toEqual([STALE_RGBA, STALE_RGBA]);
  });
});

test('nothing reaches outside the plot', () => {
  const rects = scene({ dpr: 2, range: { min: 45, max: 55 }, ticks: [50], timeTicks: [{ index: 0 }] });
  expect(rects.length).toBeGreaterThan(0);
  for (const { x, y, w, h } of rects) {
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(Math.max(x + w, y + h)).toBeLessThanOrEqual(200);
  }
});

test('nothing to draw without bars', () => {
  expect(scene({ visible: null, range: null })).toEqual([]);
});

describe('panes', () => {
  const extra = [
    { top: 100, height: 40, range: { min: 0, max: 100 }, ticks: [50] }, // the candles would fit in too
    { top: 140, height: 0, range: null, ticks: [] },
  ];
  const LAYER = 9;

  test('every pane: grid, below, candles, the last price in the main one, above', () => {
    const list = new DrawList();
    const asked = new Set<number>();
    const layers: DrawLayers = (pane, order) => {
      asked.add(pane);
      list.rect(pane, order === 'below' ? 1 : 2, 1, 100, LAYER);
    };
    const rects = build(list, { ticks: [50], timeTicks: [{ index: 0 }], extra }, layers);
    const at = rects.findIndex(({ y }) => y >= 100);
    expect(rects.slice(0, 7).map(({ color }) => color)).toEqual([1, 1, LAYER, 2, 2, colors.text, LAYER]);
    expect(at).toBe(7);
    // The clip of the extra pane cuts the grid line and what a layer draws above it. One without height is left out.
    expect(rects.slice(at).map(({ y, h, color }) => [y, h, color])).toEqual([
      [120, 1, 1],
      [100, 40, 1],
      [100, 1, LAYER],
      [100, 2, LAYER],
    ]);
    expect([...asked]).toEqual([0, 1]);
  });

  test('a layer that clips elsewhere does not cut the candles, and rectangles stay in one batch', () => {
    const plain = new DrawList();
    const expected = build(plain, { extra }, () => {});
    const list = new DrawList();
    expect(build(list, { extra }, () => list.clip(90, 90, 1, 1))).toEqual(expected);
    // One for each clip.
    expect(plain.batches).toHaveLength(2);
  });

  test('after a layer that threw, the next scene is whole', () => {
    const list = new DrawList();
    const expected = build(new DrawList(), { extra }, () => {});
    const fail: DrawLayers = (pane, order) => {
      list.rect(0, 0, 5, 5, LAYER);
      list.clip(0, 0, 1, 1);
      if (pane === 1 && order === 'above') {
        throw new Error('broken');
      }
    };
    expect(() => build(list, { extra }, fail)).toThrow('broken');
    expect(build(list, { extra }, () => {})).toEqual(expected);
  });
});

describe('with a type', () => {
  const bars = [candle(60, 80, 20, 40), candle(40, 80, 20, 60)];
  const extra = [{ top: 100, height: 40, range: { min: 0, max: 100 }, ticks: [50] }];
  const given = { bars, extra, ticks: [10, 90], timeTicks: [{ index: 0 }] };

  test('there are no candles, and everything else is the same', () => {
    // The candles are the four rectangles after the three lines of the grid.
    const expected = scene(given).filter((_, i) => i < 3 || i >= 7);
    expect(
      build(
        new DrawList(),
        given,
        () => {},
        () => {},
      ),
    ).toEqual(expected);
    expect(expected.map(({ color }) => color).slice(0, 5)).toEqual([
      colors.grid,
      colors.grid,
      colors.grid,
      colors.text,
      colors.grid,
    ]);
  });

  test('it is drawn between below and above, once, and not cut by a layer that clips elsewhere', () => {
    const calls: string[] = [];
    const list = new DrawList();
    const layers: DrawLayers = (pane, order) => {
      calls.push(`${order} ${pane}`);
      list.clip(90, 90, 1, 1);
    };
    const rects = build(list, given, layers, () => {
      calls.push('type');
      list.rect(10, 10, 20, 20, 9);
    });
    expect(calls).toEqual(['below 0', 'type', 'above 0', 'below 1', 'above 1']);
    expect(rects.filter(({ color }) => color === 9)).toEqual([{ x: 10, y: 10, w: 20, h: 20, color: 9 }]);
  });
});

test('a rectangle of the painter from frame values covers exactly the body of its candle', () => {
  // Rising bodies at many prices, so that edges land on and near half a device pixel.
  const bars = Array.from({ length: 40 }, (_, i) => candle(10 + i * 0.7, 95, 5, 50 + i * 1.1));
  const range = { min: 0, max: 100 };
  const axis = new PriceAxis(range, 100);
  const wrong: string[] = [];
  let compared = 0;
  for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) {
    // Every width with one of the screens is enough.
    const share = { 1: 0.1, 2: 1, 3: 0.35 }[dpr] ?? 0.7;
    const config = configOf({ candles: { width: share } });
    for (const barWidth of [0.5, 1, 2, 2.9, 3, 4, 5.3, 6, 7, 8, 9.7, 11, 13.33, 16, 40, 100]) {
      for (let step = 0; step < 24; step++) {
        const view = { barWidth, rightOffset: step / 8 - 1 };
        const list = new DrawList();
        // Of a thin candle only the wick is drawn, which is as wide as its body would be.
        const thin = barWidth * dpr < 3;
        build(list, { dpr, bars, view, range, config, width: 101 }, (_, order) => {
          if (order !== 'above') {
            return;
          }
          const painter = createPainter(list, { top: 0, width: 101, height: 100, dpr }, () => 9);
          const bodyWidth = candleWidths(barWidth, dpr, share).body / dpr;
          // As a module does it, from what a frame has.
          bars.forEach(({ open, high, low, close }, i) => {
            const top = axis.y(thin ? high : close);
            const bottom = axis.y(thin ? low : open);
            painter.rect(xOfIndex(view, 101, bars.length, i) - bodyWidth / 2, top, bodyWidth, bottom - top, 'x');
          });
        });
        const shapes = (color: number) =>
          drawnRects(list)
            .filter((rect) => rect.color === color)
            .map(({ x, y, w, h }) => [x, y, w, h].join());
        const candles = shapes(colors.up);
        const own = shapes(9);
        compared += own.length;
        const missing = own.filter((shape) => !candles.includes(shape));
        if (missing.length) {
          wrong.push(`dpr ${dpr} barWidth ${barWidth} offset ${view.rightOffset}: ${missing[0]}`);
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(compared).toBeGreaterThan(10_000);
});

test('from 3 device pixels per bar on a body as wide as its wick is drawn too, and at the low it is one pixel below', () => {
  const drawn = (barWidth: number) =>
    scene({
      bars: [candle(50, 60, 50, 50)],
      view: { barWidth, rightOffset: 5 },
      config: configOf({ lastPrice: false }),
    });
  expect(drawn(3)).toMatchObject([
    { x: 83, y: 40, w: 1, h: 10 },
    { x: 83, y: 50, w: 1, h: 1 },
  ]);
  expect(drawn(2.9)).toMatchObject([{ y: 40, w: 1, h: 10 }]);
});

test('candles drawn from frame values are ours to the pixel, with their wicks', () => {
  const random = randomSource(7);
  const bars = Array.from({ length: 200 }, (_, i) => {
    if (i === 199) {
      return candle(9, 9, 9, 9); // the lowest one, at the edge of the pane
    }
    // For the range that cuts bars: a body and a wick that begin in the last half pixel above the edge, and some cut at both ends.
    if (i === 198) {
      return candle(30, 50, 10, 15);
    }
    if (i === 197) {
      return candle(20, 30, 12, 14);
    }
    const [open, close] =
      i % 5 === 2 ? [20 + 9 * random(), 71 + 9 * random()] : [20 + 60 * random(), 20 + 60 * random()];
    if (i % 5 === 0) {
      return candle(open, open, open, open);
    }
    return candle(
      open,
      Math.max(open, close) + 10 * random(),
      Math.min(open, close) - 10 * random(),
      i % 5 === 1 ? open : close,
    );
  });
  const [width, height] = [401, 100];
  const all = autoRange(bars, 0, 199, 0.01, 0);
  const cut = { min: 29.95, max: 70 };
  const wrong: string[] = [];
  let compared = 0;
  for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.625, 3]) {
    const share = { 2: 1, 3: 0.35 }[dpr] ?? 0.7;
    for (const barWidth of [0.5, 1, 2, 2.9, 3, 4, 5.3, 6, 7, 8, 9.7, 11, 13.33, 16, 40, 100]) {
      const { wick, body } = candleWidths(barWidth, dpr, share);
      for (const wicks of [true, false]) {
        const config = configOf({ candles: { width: share, wicks }, lastPrice: false });
        const [bodyWidth, wickWidth] = [body / dpr, wicks ? wick / dpr : 0];
        for (const [rightOffset, range] of [
          [-1, all],
          [0.125, all],
          [-1, cut],
          [1.75, cut],
        ] as const) {
          const view = { barWidth, rightOffset };
          const visible = visibleRange(view, width, 200)!;
          const axis = new PriceAxis(range, height);
          const y = (price: number) => axis.y(price);
          const list = new DrawList();
          const painter = createPainter(list, { top: 0, width, height, dpr }, Number);
          for (let i = visible.from; i <= visible.to; i++) {
            const { open, high, low, close } = bars[i]!;
            const color = String(close >= open ? colors.up : colors.down);
            // As docs/modules.md tells the author of a module.
            const shape = (size: number, from: number, to: number) => {
              if (y(from) > height) {
                return;
              }
              const top = Math.min(y(from), height - 2e-9);
              const end = top > height / 2 ? Math.min(y(to), height) : y(to);
              painter.rect(xOfIndex(view, width, 200, i) - size / 2, top, size, end - top || 1e-9, color);
            };
            if (wickWidth) {
              shape(wickWidth, high, low);
            }
            if (bodyWidth > wickWidth) {
              shape(bodyWidth, Math.max(open, close), Math.min(open, close));
            }
          }
          const own = drawnRects(list);
          const ours = scene({ dpr, bars, visible, view, range, config, width });
          // Ours then has a body as wide as its wick too: covered by the wick, or the one pixel below it, as in the test above.
          const both = wicks && body === wick && barWidth * dpr >= 3;
          const wanted = ours.filter(({ x, y, h }, i) => {
            const before = ours[i - 1];
            if (!both || before?.x !== x) {
              return true;
            }
            const end = before.y + before.h;
            return !(y + h <= end || (y === end && h === 1));
          });
          compared += own.length;
          if (JSON.stringify(own) !== JSON.stringify(wanted)) {
            wrong.push(`dpr ${dpr} barWidth ${barWidth} offset ${rightOffset} wicks ${wicks} from ${range.min}`);
          }
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  expect(compared).toBeGreaterThan(50_000);
});

describe('the configuration', () => {
  const configured = (options: Partial<ChartOptions>, overrides: Overrides = {}) =>
    scene({
      ticks: [10],
      timeTicks: [{ index: 0 }],
      bars: [candle(60, 80, 20, 40)],
      config: configOf(options),
      ...overrides,
    });
  const GRID = [
    { x: 0, w: 100, h: 1 },
    { y: 0, w: 1, h: 100 },
  ];
  const isLine = ({ y, color }: { y: number; color: number }) => y === 60 && color === colors.text;

  test('the body is a share of the bar, and the wick stays', () => {
    for (const [width, expected] of [
      [0.1, 1],
      [0.5, 9],
      [1, 19],
    ] as const) {
      const [wick, body] = configured({ candles: { width }, grid: false }, { view: { barWidth: 20, rightOffset: 2 } });
      expect([wick!.w, body!.w]).toEqual([1, expected]);
    }
  });

  test('without wicks: the bodies alone, also of candles that are thin', () => {
    for (const barWidth of [8, 2]) {
      const without = configured({ candles: { wicks: false }, grid: false }, { view: { barWidth, rightOffset: 5 } });
      expect(without.filter((rect) => !isLine(rect))).toMatchObject([{ y: 40, h: 20, w: barWidth === 8 ? 5 : 1 }]);
    }
  });

  test('the grid by direction, and none', () => {
    const grid = (value: ChartOptions['grid']) =>
      configured({ grid: value }).filter(({ color }) => color === colors.grid);
    expect(grid({ vertical: true })).toMatchObject(GRID);
    expect(grid({})).toMatchObject([GRID[0]]);
    expect(grid({ vertical: false })).toMatchObject([GRID[0]]);
    expect(grid({ vertical: true, horizontal: false })).toMatchObject([GRID[1]]);
    for (const none of [false, { horizontal: false }] as const) {
      expect(grid(none)).toEqual([]);
    }
  });
});
