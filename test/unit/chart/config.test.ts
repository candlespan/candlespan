import { describe, expect, test } from 'vitest';
import { givenLook, legendInset, legendShare, resolveConfig, resolveLook } from '../../../src/chart/config.ts';
import type { ChartOptions, Theme } from '../../../src/types.ts';

const STAGE_1 = {
  candles: { width: 0.7, wicks: true, hollow: true },
  grid: { vertical: false, horizontal: true },
  crosshair: { vertical: true, horizontal: true, labels: true },
  lastPrice: { line: 'short', color: 'text', label: true },
  legend: { symbol: true, time: true, prices: true, modules: true, background: 0 },
  priceAxis: { margin: 0.1, minWidth: 56, format: undefined },
  timeAxis: { format: undefined },
  view: { barWidth: 8, minBarWidth: 0.5, maxBarWidth: 100, maxBars: 50_000, rightBars: 5 },
  input: { drag: true, wheel: true, pinch: true, keyboard: true, priceAxis: true },
  panes: { height: 0.2, maxHeight: 0.5 },
};
const groups = Object.keys(STAGE_1) as (keyof typeof STAGE_1)[];
const canBeOff = ['grid', 'crosshair', 'lastPrice', 'legend', 'priceAxis', 'timeAxis', 'input'];

/** What untyped code can pass. */
const resolve = (options: object) => resolveConfig(options as Partial<ChartOptions>);

test('without options every value is the one of stage 1', () => {
  expect(resolve({})).toEqual(STAGE_1);
});

test('one value of a group leaves the others at their default; undefined and a missing group too', () => {
  expect(resolve({ candles: { width: 0.4 }, legend: { prices: false }, view: { rightBars: 0 } })).toEqual({
    ...STAGE_1,
    candles: { width: 0.4, wicks: true, hollow: true },
    legend: { symbol: true, time: true, prices: false, modules: true, background: 0 },
    view: { barWidth: 8, minBarWidth: 0.5, maxBarWidth: 100, maxBars: 50_000, rightBars: 0 },
  });
  for (const group of groups) {
    const names = Object.keys(STAGE_1[group]);
    const nothing = Object.fromEntries(names.map((name) => [name, undefined]));
    for (const given of [undefined, {}, nothing]) {
      expect(resolve({ [group]: given })).toEqual(STAGE_1);
    }
  }
});

test('every value that is given counts', () => {
  const format = () => 'x';
  const others = {
    candles: { width: 1, wicks: false, hollow: false },
    grid: { vertical: true, horizontal: false },
    crosshair: { vertical: false, horizontal: false, labels: false },
    lastPrice: { line: 'full', color: 'direction', label: false },
    legend: { symbol: false, time: false, prices: false, modules: false, background: 1 },
    priceAxis: { margin: 0, minWidth: 0, format },
    timeAxis: { format },
    view: { barWidth: 20, minBarWidth: 10, maxBarWidth: 30, maxBars: false, rightBars: 0 },
    input: { drag: false, wheel: false, pinch: false, keyboard: false, priceAxis: false },
    panes: { height: 0.4, maxHeight: 0.9 },
  };
  expect(resolve(others)).toEqual(others);
});

test('false for a part that can be off, and for no other', () => {
  for (const group of groups) {
    if (canBeOff.includes(group)) {
      expect(resolve({ [group]: false })).toEqual({ ...STAGE_1, [group]: false });
    } else {
      expect(() => resolve({ [group]: false })).toThrow(`"${group}"`);
    }
  }
});

describe('bad values throw and name the option', () => {
  test('a number', () => {
    for (const width of [0, 0.09, 1.1, -1, NaN, Infinity]) {
      expect(() => resolve({ candles: { width } })).toThrow(
        new RangeError(`"candles.width" has to be from 0.1 to 1, got ${width}`),
      );
    }
    for (const width of ['0.5', null, true, {}]) {
      const got = width === null ? 'null' : typeof width;
      expect(() => resolve({ candles: { width } })).toThrow(
        new TypeError(`"candles.width" has to be a number, got ${got}`),
      );
    }
    for (const [group, name, ...bad] of [
      ['legend', 'background', -0.1, 1.1],
      ['priceAxis', 'margin', -0.1, 1.1],
      ['priceAxis', 'minWidth', -1, Infinity],
      ['view', 'barWidth', 0, -8],
      ['view', 'minBarWidth', 0, -1],
      ['view', 'maxBarWidth', 0, Infinity],
      ['view', 'rightBars', -1, Infinity],
      ['view', 'maxBars', 0, 999],
      ['panes', 'height', 0, 1],
      ['panes', 'maxHeight', 0, 1],
    ] as [string, string, ...number[]][]) {
      for (const value of [...bad, NaN]) {
        expect(() => resolve({ [group]: { [name]: value } })).toThrow(RangeError);
        expect(() => resolve({ [group]: { [name]: value } })).toThrow(`"${group}.${name}"`);
      }
    }
  });

  test('a switch and a function', () => {
    for (const vertical of [1, 'true', null]) {
      const type = vertical === null ? 'null' : typeof vertical;
      expect(() => resolve({ grid: { vertical } })).toThrow(
        new TypeError(`"grid.vertical" has to be true or false, got ${type}`),
      );
    }
    for (const group of ['priceAxis', 'timeAxis']) {
      const message = `"${group}.format" has to be a function, got string`;
      expect(() => resolve({ [group]: { format: '0.00' } })).toThrow(new TypeError(message));
    }
  });

  test('a choice', () => {
    expect(resolve({ lastPrice: { line: false } }).lastPrice).toMatchObject({ line: false });
    for (const [line, got] of [
      [true, 'true'],
      ['long', '"long"'],
      [null, 'null'],
    ] as const) {
      const message = `"lastPrice.line" has to be "short" or "full" or false, got ${got}`;
      expect(() => resolve({ lastPrice: { line } })).toThrow(new TypeError(message));
    }
    expect(() => resolve({ lastPrice: { color: false } })).toThrow('"lastPrice.color" has to be "text" or "direction"');
  });

  test('a group', () => {
    for (const grid of [true, null, 'off', 0]) {
      expect(() => resolve({ grid })).toThrow(
        new TypeError(`"grid" has to be false or an object, got ${grid === null ? null : typeof grid}`),
      );
    }
    expect(() => resolve({ candles: true })).toThrow(new TypeError('"candles" has to be an object, got boolean'));
    // Without a check these would be a group without values.
    for (const [grid, got] of [
      [new Map([['vertical', false]]), 'map'],
      [new Date(), 'date'],
      [[], 'array'],
    ] as const) {
      expect(() => resolve({ grid })).toThrow(new TypeError(`"grid" has to be false or an object, got ${got}`));
    }
  });

  test('an unknown name', () => {
    expect(() => resolve({ grid: { vertcal: false } })).toThrow(new TypeError('Unknown option "grid.vertcal"'));
    // Also one that every object has.
    expect(() => resolve({ grid: { toString: false } })).toThrow('"grid.toString"');
    for (const group of groups) {
      expect(() => resolve({ [group]: { color: 'red' } })).toThrow(`"${group}.color"`);
    }
  });

  test('bar widths that contradict each other', () => {
    const message = '"view.minBarWidth" must not be above "view.maxBarWidth", got 20 and 10';
    expect(() => resolve({ view: { minBarWidth: 20, maxBarWidth: 10 } })).toThrow(new RangeError(message));
    expect(() => resolve({ view: { minBarWidth: 200 } })).toThrow('got 200 and 100');
    for (const barWidth of [4, 40]) {
      expect(() => resolve({ view: { barWidth, minBarWidth: 5, maxBarWidth: 30 } })).toThrow(
        new RangeError(`"view.barWidth" has to be from 5 to 30, got ${barWidth}`),
      );
    }
  });
});

test('values that an object has from a class or from its prototype count too', () => {
  class Grid {
    get vertical() {
      return false;
    }
  }
  for (const grid of [new Grid(), Object.create({ vertical: false })]) {
    expect(resolve({ grid }).grid).toEqual({ vertical: false, horizontal: true });
  }
  expect(() => resolve({ candles: Object.create({ width: 7 }) })).toThrow('"candles.width"');
});

test('a limit alone does not change the bar width that was asked for, or it would look like a new one', () => {
  for (const view of [{ maxBarWidth: 5 }, { minBarWidth: 20 }]) {
    expect(resolve({ view }).view.barWidth).toBe(8);
  }
});

test('the legend leaves the whole axis free, and before the first frame the least that it can have', () => {
  const inset = (priceAxis: ChartOptions['priceAxis'], axisWidth: number) =>
    legendInset(resolve({ priceAxis }), axisWidth);
  expect([inset(undefined, 56), inset(undefined, 104), inset({ minWidth: 0 }, 40), inset(false, 0)]).toEqual([
    56, 104, 40, 0,
  ]);
  expect([inset(undefined, Infinity), inset({ minWidth: 100 }, Infinity)]).toEqual([56, 100]);
});

test('the prices leave room for a legend that the usual margin has none for, but not in a low chart', () => {
  const share = (chart: number, pane: number, legend: number, margin?: number) =>
    legendShare(resolve({ priceAxis: { margin } }), chart, pane, legend);
  // The margin of 0.1 is 33 of 400 px.
  expect([share(428, 400, 0), share(428, 400, 24), share(428, 400, 29)]).toEqual([0, 0, 0]);
  expect(share(428, 400, 42)).toBe(46 / 400);
  expect(share(428, 400, 24, 0)).toBe(28 / 400);
  expect([share(219, 191, 42), share(220, 192, 42)]).toEqual([0, 46 / 192]);
  expect(share(428, 60, 60)).toBe(0.5);
});

test('the look: each value from the page, else from the theme, else the usual one', () => {
  const look = (page: Partial<ChartOptions>, theme?: Theme['defaults']) => resolveLook(givenLook(page), theme);
  const usual = resolveConfig({});
  expect(look({})).toEqual({ candles: usual.candles, grid: usual.grid, lastPrice: usual.lastPrice });
  expect(look({}, { candles: { hollow: false } }).candles).toEqual({ ...usual.candles, hollow: false });
  expect(look({ candles: { width: 0.5 } }, { candles: { hollow: false } }).candles).toEqual({
    width: 0.5,
    wicks: true,
    hollow: false,
  });
  expect(look({ candles: { hollow: true } }, { candles: { hollow: false } }).candles.hollow).toBe(true);
  expect(look({ candles: { hollow: undefined } }, { candles: { hollow: false } }).candles.hollow).toBe(false);
  expect(look({}, { grid: false }).grid).toBe(false);
  expect(look({ grid: { vertical: true } }, { grid: false }).grid).toEqual({ vertical: true, horizontal: true });
  expect(look({ lastPrice: false }, { lastPrice: { line: 'full' } }).lastPrice).toBe(false);
  expect(() => look({}, { candles: { hollow: 1 as never } })).toThrow(
    '"candles.hollow" has to be true or false, got number',
  );
  expect(givenLook({ symbol: 'A' })).toEqual({});
});
