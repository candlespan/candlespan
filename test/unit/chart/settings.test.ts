import { expect, test } from 'vitest';
import { applyChanges, checkOptions, checkRequired, settingsOf } from '../../../src/chart/settings.ts';
import type { ChartOptions, Interval } from '../../../src/types.ts';
import { FakeDatafeed } from '../../helpers/fake-datafeed.ts';

const current = settingsOf({ symbol: 'AAPL', interval: '1D', datafeed: new FakeDatafeed(), timezone: 'Asia/Tokyo' });

test('equal values are no change', () => {
  const { changed } = applyChanges(current, { symbol: 'AAPL', datafeed: current.datafeed, modules: undefined });
  expect([...changed]).toEqual([]);
});

test('a new value is a change', () => {
  const { options, changed } = applyChanges(current, { symbol: 'MSFT', interval: '1h' });
  expect([...changed]).toEqual(['symbol', 'interval']);
  expect(options).toEqual({ ...current, symbol: 'MSFT', interval: '1h' });
  expect(current.symbol).toBe('AAPL');
});

test.each(['volume.height', [5], {}, null])('fixed has to be a list of texts, not %j', (fixed) => {
  const wrong = { fixed } as unknown as Partial<ChartOptions>;
  expect(() => checkOptions(wrong)).toThrow('"fixed" has to be a list of names such as "volume.height"');
  expect(() => applyChanges(current, wrong)).toThrow(TypeError);
});

test('the same names in another array are no change', () => {
  expect(() => checkOptions({ fixed: [] })).not.toThrow();
  const { options } = applyChanges(current, { fixed: ['a.b'] });
  expect([...applyChanges(options, { fixed: ['a.b'] }).changed]).toEqual([]);
  expect([...applyChanges(options, { fixed: ['a.c'] }).changed]).toEqual(['fixed']);
  expect([...applyChanges(options, { fixed: undefined }).changed]).toEqual(['fixed']);
});

test('a timezone that exists is accepted', () => {
  const changes = { timezone: 'America/New_York' };
  expect(applyChanges(current, changes).options).toEqual({ ...current, ...changes });
  expect(() => checkOptions(changes)).not.toThrow();
});

test('undefined resets an optional setting', () => {
  const { options, changed } = applyChanges(current, { timezone: undefined });
  expect('timezone' in options).toBe(false);
  expect([...changed]).toEqual(['timezone']);
});

test('undefined for symbol, interval or datafeed throws TypeError, in update and at the start', () => {
  for (const key of ['symbol', 'interval', 'datafeed']) {
    const reason = new TypeError(`"${key}" cannot be undefined`);
    expect(() => applyChanges(current, { [key]: undefined })).toThrow(reason);
    expect(() => checkOptions({ ...current, [key]: undefined })).toThrow(reason);
  }
});

test('a symbol, an interval or a datafeed that no chart can use throws TypeError, in update and at the start', () => {
  const datafeed = Object.assign(new FakeDatafeed(), { subscribeBars: undefined });
  for (const [key, value] of [
    ...['symbol', 'interval'].flatMap((key) => [null, '', 5, {}].map((value) => [key, value] as const)),
    ...[null, '', 5, {}, datafeed].map((value) => ['datafeed', value] as const),
  ]) {
    const wrong = { [key]: value } as Partial<ChartOptions>;
    const reason = `"${key}" has to be `;
    expect(() => applyChanges(current, wrong)).toThrow(TypeError);
    expect(() => applyChanges(current, wrong)).toThrow(reason);
    expect(() => checkOptions({ ...current, ...wrong })).toThrow(reason);
  }
});

test('a callback that is no function throws TypeError, in update and at the start', () => {
  for (const name of ['onError', 'onChange', 'onSave', 'onReadout']) {
    for (const value of ['log', 5, null, {}]) {
      const wrong = { [name]: value } as Partial<ChartOptions>;
      const reason = new TypeError(`"${name}" has to be a function`);
      expect(() => applyChanges(current, wrong)).toThrow(reason);
      expect(() => checkOptions({ ...current, ...wrong })).toThrow(reason);
    }
    expect(() => checkOptions({ [name]: undefined })).not.toThrow();
  }
});

test('a chart cannot start without a symbol, an interval or a datafeed', () => {
  expect(() => checkRequired(current)).not.toThrow();
  for (const key of ['symbol', 'interval', 'datafeed'] as const) {
    const { [key]: _, ...others } = current;
    expect(() => checkRequired(others)).toThrow(new TypeError(`"${key}" cannot be undefined`));
  }
});

test('a name that no chart knows throws, like one in a group, whatever its value', () => {
  for (const [name, value] of [
    ['timeZone', 'Asia/Tokyo'],
    ['crossHair', false],
    ['theme', undefined],
    ['toString', null],
  ] as const) {
    const wrong = { [name]: value } as Partial<ChartOptions>;
    const hint = name === 'theme' ? ': themes, languages, volume and indicators are modules and go into "modules"' : '';
    const reason = new TypeError(`Unknown option "${name}"${hint}`);
    expect(() => applyChanges(current, wrong)).toThrow(reason);
    expect(() => checkOptions({ ...current, ...wrong })).toThrow(reason);
  }
});

test('a datafeed for the TradingView library: the message says how to wrap it', () => {
  const datafeed = Object.assign(new FakeDatafeed(), { onReady() {}, unsubscribeBars() {} });
  expect(() => checkOptions({ datafeed })).toThrow(/fromTradingViewDatafeed/);
  // One of these names alone can be anything.
  expect(() => checkOptions({ datafeed: Object.assign(new FakeDatafeed(), { onReady() {} }) })).not.toThrow();
});

test('every option of the type is known', () => {
  const all: { [Name in keyof Required<ChartOptions>]: ChartOptions[Name] } = {
    symbol: 'MSFT',
    interval: '1h',
    datafeed: new FakeDatafeed(),
    timezone: 'UTC',
    modules: [],
    fixed: [],
    onError() {},
    onChange() {},
    onSave() {},
    onReadout() {},
    saved: {},
    barWidth: 8,
    candles: {},
    grid: false,
    crosshair: false,
    lastPrice: false,
    legend: false,
    priceAxis: false,
    timeAxis: false,
    view: {},
    input: false,
    panes: {},
  };
  expect(() => checkOptions(all)).not.toThrow();
  const { saved: _, barWidth: __, ...changes } = all;
  expect(() => applyChanges(current, changes)).not.toThrow();
});

test('saved and barWidth in update throw, also undefined', () => {
  for (const saved of [{}, undefined]) {
    expect(() => applyChanges(current, { timezone: 'UTC', saved })).toThrow(
      new TypeError('"saved" counts only at the start. Call chart.open()'),
    );
  }
  for (const barWidth of [8, undefined]) {
    expect(() => applyChanges(current, { barWidth })).toThrow(
      new TypeError('"barWidth" counts only at the start. Set "view.barWidth"'),
    );
  }
});

test('an interval that no chart can draw throws RangeError, in update and at the start', () => {
  for (const interval of ['1d', '60', '1.5h', '0m', ' 1m'] as Interval[]) {
    const reason = expect.objectContaining({
      name: 'RangeError',
      message: expect.stringContaining(`Invalid interval: "${interval}". `),
    });
    expect(() => applyChanges(current, { interval })).toThrow(reason);
    expect(() => checkOptions({ ...current, interval })).toThrow(reason);
  }
  for (const interval of ['1s', '45m', '2h', '1D', '1W', '12M'] as const) {
    expect(() => checkOptions({ interval })).not.toThrow();
  }
});

test('options that are no object throw TypeError, in update and at the start', () => {
  for (const wrong of [undefined, null, 'AAPL', 5] as unknown as ChartOptions[]) {
    const reason = new TypeError('The options have to be an object');
    expect(() => applyChanges(current, wrong)).toThrow(reason);
    expect(() => checkOptions(wrong)).toThrow(reason);
  }
});

test('a bad timezone throws and changes nothing', () => {
  const before = { ...current };
  expect(() => applyChanges(current, { symbol: 'MSFT', timezone: 'Mars/Base' })).toThrow(RangeError);
  expect(current).toEqual(before);
  expect(() => checkOptions({ timezone: 'Mars/Base' })).toThrow(RangeError);
});

test('a bad list of modules throws and changes nothing', () => {
  const module = { name: 'a', attach() {} };
  for (const [modules, error] of [
    [[module, false], TypeError],
    [[{ name: 'a' }], TypeError],
    [module, TypeError],
    [null, TypeError],
    [[module, module], RangeError],
  ] as unknown as [never, new () => Error][]) {
    expect(() => applyChanges(current, { symbol: 'MSFT', modules })).toThrow(error);
    expect(() => checkOptions({ modules })).toThrow(error);
  }
  const lazy = async () => module;
  expect(applyChanges(current, { modules: [module, lazy] }).options.modules).toEqual([module, lazy]);
});

test('the same content in a new object is no change, a new format function is one', () => {
  const format = (price: number) => `$${price}`;
  const { options } = applyChanges(current, { grid: { vertical: true }, priceAxis: { format }, legend: false });
  const changed = (changes: Partial<ChartOptions>) => [...applyChanges(options, changes).changed];
  expect(changed({ grid: { vertical: true }, priceAxis: { format }, legend: false })).toEqual([]);
  // Also when a default is written out, and for a group that never was there.
  expect(
    changed({ grid: { horizontal: true, vertical: true }, candles: { width: 0.7 }, view: {}, input: undefined }),
  ).toEqual([]);
  expect(changed({ priceAxis: { format: (price) => `$${price}` } })).toEqual(['priceAxis']);
  expect(changed({ grid: undefined, legend: {}, crosshair: false })).toEqual(['grid', 'legend', 'crosshair']);
});

test('undefined puts a whole group back, and a group replaces the one before', () => {
  const { options } = applyChanges(current, { candles: { width: 0.3, wicks: false }, view: { maxBarWidth: 5 } });
  expect(options.view.maxBarWidth).toBe(5);
  expect(applyChanges(options, { candles: { width: 0.4 }, view: undefined }).options).toEqual({
    ...current,
    candles: { width: 0.4, wicks: true, hollow: true },
  });
});

test('a limit that does not allow the default bar width stays, whatever else changes', () => {
  const { options } = applyChanges(current, { view: { minBarWidth: 10 } });
  const next = applyChanges(options, { grid: false, view: { minBarWidth: 10 } });
  expect([...next.changed]).toEqual(['grid']);
  expect(next.options.view).toEqual({ barWidth: 8, minBarWidth: 10, maxBarWidth: 100, maxBars: 50_000, rightBars: 5 });
  expect([...applyChanges(options, { view: { minBarWidth: 12 } }).changed]).toEqual(['view']);
});

test('an object that the page changes later changes nothing, until it is passed again', () => {
  const grid = { vertical: true };
  const { options } = applyChanges(settingsOf({ ...current, grid }), {});
  grid.vertical = false;
  expect(options.grid).toEqual({ vertical: true, horizontal: true });
  expect([...applyChanges(options, { grid }).changed]).toEqual(['grid']);
});

test('a bad option throws and changes nothing', () => {
  const before = { ...current };
  expect(() => applyChanges(current, { symbol: 'MSFT', candles: { width: 2 } })).toThrow('candles.width');
  expect(current).toEqual(before);
  expect(() => checkOptions({ view: { minBarWidth: 9, maxBarWidth: 1 } })).toThrow('view.minBarWidth');
});
