import { describe, expect, test, vi } from 'vitest';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import * as entry from '../../../src/indicators.ts';
import type { ActiveItem } from '../../../src/indicators/active-list.ts';
import {
  defineIndicator,
  ema,
  macd,
  rsi,
  sma,
  type ActiveIndicator,
  type Indicator,
  type IndicatorsApi,
} from '../../../src/indicators.ts';
import { titleOf } from '../../../src/indicators/indicator-layer.ts';
import { showIndicators } from '../../../src/indicators/show.ts';
import { withOptions } from '../../../src/indicators/options.ts';
import { translate } from '../../../src/text.ts';
import type { Bar } from '../../../src/types.ts';
import { element, fakeModule } from '../../helpers/fake-module.ts';
import { barsOf, IndicatorChart, indicators, newList } from '../../helpers/indicator-chart.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';

const available = [sma, ema, rsi, macd];
const bars = barsOf(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i)));

type Options = Partial<Parameters<typeof indicators<(typeof available)[number]>>[0]>;

/** The module on a chart, and its API as the page gets it. */
function chartWith(options: Options = {}, ...before: ReturnType<typeof language>[]) {
  const module = indicators({ available, ...options });
  const chart = new IndicatorChart(...before, module);
  const api = chart.fake.host.apis.indicators as IndicatorsApi<(typeof available)[number]>;
  const labels = () => chart.frame({ bars }).map(({ layers }) => layers.map(({ label }) => label));
  return { chart, api, labels };
}

const broken = defineIndicator({
  ...rsi,
  id: 'broken',
  calculate: () => {
    throw new Error('boom');
  },
});

describe('add, change and remove', () => {
  test('are on the chart in the next frame, and `onChange` gets the whole list once for each', () => {
    const saved: (readonly ActiveIndicator[])[] = [];
    const { chart, api, labels } = chartWith({ initial: [{ id: 'rsi' }], onChange: (active) => saved.push(active) });
    expect(saved).toEqual([]);
    const added = api.add({ id: 'sma', inputs: { length: 50 } });
    expect(added).toEqual({
      key: expect.stringMatching(/^[\w-]{16}$/),
      id: 'sma',
      inputs: { length: 50, color: sma.inputs.color.default, width: 1.5 },
    });
    expect(labels()).toEqual([['SMA 50'], ['RSI 14']]);
    api.change(added, { inputs: { length: 7 } });
    expect(labels()).toEqual([['SMA 7'], ['RSI 14']]);
    api.remove(api.active[0]!);
    expect(labels()).toEqual([['SMA 7']]);
    expect(saved.map((active) => active.map(({ id, inputs }) => `${id} ${inputs!.length}`))).toEqual([
      ['rsi 14', 'sma 50'],
      ['rsi 14', 'sma 7'],
      ['sma 7'],
    ]);
    expect(chart.errors).toEqual([]);
  });

  test('the same one twice: each item stands for its own, also after its inputs have changed', () => {
    const { api, labels } = chartWith();
    const [first, second] = [api.add({ id: 'sma' }), api.add({ id: 'sma' })];
    api.change(second, { inputs: { length: 50 } });
    api.change(second, { inputs: { color: '#112233' } });
    expect(labels()).toEqual([['SMA 20', 'SMA 50']]);
    api.remove(first);
    api.remove(first);
    expect(labels()).toEqual([['SMA 50']]);
    expect(api.active[0]).toEqual({ ...second, inputs: { length: 50, color: '#112233', width: 1.5 } });
  });

  test('`active` as JSON is an `initial`, and changing what was read changes nothing', () => {
    const { api } = chartWith();
    api.add({ id: 'sma', inputs: { length: 50 } });
    api.add({ id: 'macd' });
    const again = chartWith({ initial: JSON.parse(JSON.stringify(api.active)) });
    expect(again.labels()).toEqual([['SMA 50'], ['MACD 12 26 9']]);
    expect(again.api.active).toEqual(api.active);
    expect(again.chart.errors).toEqual([]);
    (api.active as unknown[]).pop();
    expect(() => Object.assign(api.active[0]!.inputs, { length: 5 })).toThrow(TypeError);
    expect(api.active).toHaveLength(2);
  });

  test('a wrong argument throws to the caller, in English, and changes nothing', () => {
    const onChange = vi.fn();
    const { chart, api, labels } = chartWith({ initial: [{ id: 'sma' }], onChange }, language(pl));
    const [item] = api.active;
    const other = chartWith().api.add({ id: 'sma' });
    const loose = api as unknown as { add(indicator: unknown): void; change(item: unknown, changes: unknown): void };
    const calls: [() => void, ErrorConstructor, string][] = [
      [() => api.add({ id: 'vwap' as 'sma' }), RangeError, 'Unknown indicator: "vwap"'],
      [
        () => api.add({ id: 'sma', inputs: { length: 0 } }),
        RangeError,
        '"sma" does not take these inputs: length: 0 (At least 1)',
      ],
      [
        () => api.add({ id: 'sma', inputs: null as never }),
        RangeError,
        '"sma" does not take these inputs: not an object',
      ],
      [
        () => api.change(item!, { inputs: { length: 2.5 } }),
        RangeError,
        '"sma" does not take these inputs: length: 2.5 (Whole numbers only)',
      ],
      [
        () => api.change(item!, { inputs: { size: 5 } as never }),
        RangeError,
        '"sma" does not take these inputs: size: 5 (Unknown setting)',
      ],
      [
        () => api.change(item!, { inputs: { size: undefined } as never }),
        RangeError,
        'size: undefined (Unknown setting)',
      ],
      [() => api.change(item!, { inputs: 5 as never }), RangeError, '"sma" does not take these inputs: not an object'],
      [() => api.change(other, { inputs: { length: 5 } }), RangeError, 'This indicator is not on the chart any more'],
      [
        () => api.change({ id: 'sma', key: 5 } as unknown as typeof other, { inputs: { length: 5 } }),
        TypeError,
        'indicators: this is no item of "active"',
      ],
      [
        () => api.change({ id: 'sma' } as typeof other, { inputs: { length: 5 } }),
        TypeError,
        'indicators: this is no item of "active"',
      ],
      [() => loose.add('sma'), TypeError, 'indicators: options must be an object'],
      [() => loose.add({ id: 'sma', length: 5 }), TypeError, 'indicators: unknown option "length"'],
      [() => loose.change(item, { length: 5 }), TypeError, 'indicators: unknown option "length"'],
      [
        () => api.change(item!, { hidden: 1 as never }),
        TypeError,
        'indicators: "hidden" must be a boolean, got number',
      ],
      [() => api.change(item!, { inputs: { length: 0 }, hidden: true }), RangeError, 'length: 0 (At least 1)'],
      [() => api.remove(undefined as never), TypeError, 'indicators: this is no item of "active"'],
      [() => api.remove('sma' as never), TypeError, 'indicators: this is no item of "active"'],
    ];
    for (const [call, type, message] of calls) {
      expect(call).toThrow(type);
      expect(call).toThrow(message);
    }
    api.remove(other);
    expect(labels()).toEqual([['SMA 20']]);
    expect([onChange.mock.calls, chart.errors, chart.fake.host.failed]).toEqual([[], [], []]);
  });

  test('the message names what is wrong, also what JSON cannot write', () => {
    const { api } = chartWith();
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const shown: [unknown, string][] = [
      [NaN, 'NaN'],
      [1e999, 'Infinity'],
      [5n, '5'],
      ['50', '"50"'],
      [null, 'null'],
      [circular, 'an object'],
      [Object.create(null), 'an object'],
    ];
    for (const [length, text] of shown) {
      expect(() => api.add({ id: 'sma', inputs: { length: length as number, width: 2 } })).toThrow(
        new RangeError(`"sma" does not take these inputs: length: ${text} (Not a number)`),
      );
    }
    expect(() => api.add({ id: 'sma', inputs: { length: 0, color: 'red' } })).toThrow(
      '"sma" does not take these inputs: length: 0 (At least 1), color: "red" (Not a color like #e0a030)',
    );
    expect(() => api.add({ id: 'macd', inputs: { fast: 30 } })).toThrow(
      '"macd" does not take these inputs: The fast length has to be below the slow one',
    );
    expect(api.active).toEqual([]);
  });

  test('undefined is the same as missing: `add` takes the default, `change` leaves the input as it is', () => {
    const onChange = vi.fn();
    const { api } = chartWith({
      initial: [{ id: 'sma', inputs: { length: 50, color: '#ff0000', width: 3 } }],
      onChange,
    });
    api.change(api.active[0]!, { inputs: { length: undefined, width: 2 } });
    expect(api.active[0]!.inputs).toEqual({ length: 50, color: '#ff0000', width: 2 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      { id: 'sma', key: 'sma~0', inputs: { length: 50, color: '#ff0000', width: 2 } },
    ]);
    expect(api.add({ id: 'sma', inputs: { length: undefined } }).inputs.length).toBe(20);
  });

  test('a change to the same values is none', () => {
    const onChange = vi.fn();
    const { api } = chartWith({ initial: [{ id: 'sma' }], onChange });
    api.change(api.active[0]!, { inputs: { length: 20 } });
    api.change(api.active[0]!, { inputs: {} });
    expect(onChange).not.toHaveBeenCalled();
    api.change(api.active[0]!, { inputs: { length: 20, width: 2 } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('after the module has left, nothing happens any more', () => {
    const onChange = vi.fn();
    const { chart, api } = chartWith({ initial: [{ id: 'sma' }], onChange });
    chart.fake.host.set([]);
    expect([api.add({ id: 'ema' }), api.update({ legend: false }), chart.fake.host.apis.indicators]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('options', () => {
  test('wrong and unknown ones throw, at the start and later, and then nothing changes', () => {
    const { api, labels } = chartWith({ initial: [{ id: 'sma' }] });
    const wrong: [object, ErrorConstructor, string][] = [
      [{ menus: true }, TypeError, 'indicators: unknown option "menus"'],
      [{ available: sma }, TypeError, 'indicators: "available" must be a list of indicators'],
      [{ available: null }, TypeError, 'indicators: "available" must be a list of indicators'],
      [{ available: [sma, undefined] }, TypeError, 'indicators: "available" has no indicator at place 1'],
      [{ available: ['sma'] }, TypeError, 'indicators: "available" has no indicator at place 0'],
      [{ available: [null] }, TypeError, 'indicators: "available" has no indicator at place 0'],
      [{ available: [{ ...sma, inputs: undefined }] }, RangeError, 'Indicator "sma": needs inputs and plots'],
      [{ available: [{ ...sma, plots: null }] }, RangeError, 'Indicator "sma": needs inputs and plots'],
      [{ available: [sma, sma] }, RangeError, 'Indicator "sma" is in "available" twice'],
      [{ available: [{ ...sma, pane: 'top' }] }, RangeError, 'Indicator "sma": needs a pane, "main" or "own"'],
      [{ onChange: 5 }, TypeError, 'indicators: "onChange" must be a function, got number'],
      [{ controls: 'no' }, TypeError, 'indicators: "controls" must be a boolean, got string'],
      [{ legend: 0 }, TypeError, 'indicators: "legend" must be a boolean, got number'],
    ];
    for (const [options, type, message] of wrong) {
      for (const call of [
        () => entry.indicators({ available, ...options } as never),
        () => api.update({ legend: false, ...options } as never),
      ]) {
        expect(call).toThrow(type);
        expect(call).toThrow(message);
      }
    }
    expect(() => api.update({ legend: false, initial: [] } as never)).toThrow(
      '"initial" is what a chart starts with, and cannot be updated',
    );
    for (const wrong of [null, 5]) {
      expect(() => api.update(wrong as never)).toThrow('indicators: options must be an object');
    }
    expect(() => entry.indicators(undefined as never)).toThrow('"available" must be a list of indicators');
    expect(labels()).toEqual([['SMA 20']]);
  });

  test('update({ available }): what is on the chart stays and can be changed, `add` takes the new ones', () => {
    const onChange = vi.fn();
    const { api, labels } = chartWith({ initial: [{ id: 'sma' }], onChange });
    api.update({ available: [rsi] });
    expect(labels()).toEqual([['SMA 20']]);
    expect(onChange).not.toHaveBeenCalled();
    expect(() => api.add({ id: 'sma' })).toThrow('Unknown indicator: "sma"');
    api.change(api.active[0]!, { inputs: { length: 50 } });
    api.add({ id: 'rsi' });
    expect(labels()).toEqual([['SMA 50'], ['RSI 14']]);
    api.remove(api.active[0]!);
    expect(labels()).toEqual([[], ['RSI 14']]);
  });

  test('update({ onChange }): only the new one is called, and none after undefined', () => {
    const [old, next] = [vi.fn(), vi.fn()];
    const { api } = chartWith({ onChange: old });
    api.update({ legend: true });
    api.add({ id: 'sma' });
    api.update({ onChange: next });
    api.add({ id: 'ema' });
    api.update({ onChange: undefined }); // the user has logged out
    api.add({ id: 'rsi' });
    expect([old.mock.calls.length, next.mock.calls.length]).toEqual([1, 1]);
  });

  test('update: undefined puts an option back to its default, and `available` has none', () => {
    const { api, labels } = chartWith({ initial: [{ id: 'sma' }], legend: false });
    api.update({ legend: undefined });
    expect(labels()).toEqual([['SMA 20']]);
    expect(() => api.update({ available: undefined })).toThrow('"available" must be a list of indicators');
    // The menu itself needs a DOM.
    expect(withOptions({ available, controls: false }, { controls: undefined }).controls).toBe(true);
    const own = withOptions(
      {},
      { available, controls: false, place: 'top', legend: false, denied: { sma: 'No' }, onChange() {}, onDenied() {} },
    );
    expect(withOptions(own, {})).toEqual(own);
  });

  test('update: an instance keeps what it has from its class', () => {
    class Saved {
      onChange() {}
      get legend() {
        return false;
      }
    }
    expect(withOptions({ available }, new Saved())).toMatchObject({
      onChange: Saved.prototype.onChange,
      controls: true,
      legend: false,
    });
  });

  test('the options can be an instance, with onChange as a method of its class', () => {
    const saved: (readonly ActiveIndicator[])[] = [];
    class Options {
      available = [sma, ema];
      controls = false;
      get initial() {
        return [{ id: 'sma' }] as const;
      }
      onChange(active: readonly ActiveIndicator[]) {
        saved.push(active);
      }
    }
    const chart = new IndicatorChart(entry.indicators(new Options()));
    expect(chart.frame({ bars })[0]!.layers[0]!.label).toBe('SMA 20');
    (chart.fake.host.apis.indicators as IndicatorsApi).add({ id: 'ema' });
    expect(saved.map((active) => active.map(({ id }) => id))).toEqual([['sma', 'ema']]);
  });

  test('update changes one chart, not the others with the same module', () => {
    const module = indicators({ available, initial: [{ id: 'sma' }] });
    const [a, b] = [new IndicatorChart(module), new IndicatorChart(module)];
    const { redraws } = a.fake;
    (a.fake.host.apis.indicators as IndicatorsApi).update({ legend: false });
    expect(a.fake.redraws).toBe(redraws + 1);
    expect([a, b].map((chart) => chart.frame({ bars })[0]!.layers[0]!.label)).toEqual([undefined, 'SMA 20']);
  });

  test('legend: false takes the rows away, not the lines. One that fails still says so', () => {
    const { chart, api } = chartWith({
      available: [sma, broken] as never,
      legend: false,
      initial: [{ id: 'sma' }, { id: 'broken' as never }],
    });
    const [main, own] = chart.frame({ bars });
    // Always, also in a chart that has no rows of modules.
    expect([main!.layers[0]!.row, own!.layers[0]!.row]).toEqual([
      null,
      expect.objectContaining({ label: 'RSI: error', always: true }),
    ]);
    expect(main!.layers[0]!.lines[0]!.values.at(-1)).not.toBeNaN();
    api.update({ legend: true });
    expect(chart.frame({ bars })[0]!.layers[0]!.label).toBe('SMA 20');
  });
});

describe('the buttons in the legend', () => {
  test('controls: false has none', () => {
    const { chart } = chartWith({ initial: [{ id: 'sma' }] });
    expect(chart.frame({ bars })[0]!.layers[0]!.row!.actions).toBeUndefined();
  });

  test('belong to their indicator, also after a change, after a failure and without the other rows', () => {
    let isShown = true;
    const list = newList([sma, broken]);
    const items = [list.add('sma'), list.add('sma'), list.add('broken')];
    const module = fakeModule(
      'live',
      (chart) =>
        showIndicators(
          chart,
          list,
          {
            isShown: () => isShown,
            actions: ({ key }, title) => [{ icon: 'remove', label: `${key} ${title}`, run: () => list.remove(key) }],
            canRemove: () => true,
            remove() {},
            reload() {},
          },
          { clock: new FakeClock(), random: () => 0.5 },
        ).end,
    );
    const chart = new IndicatorChart(module);
    const buttons = () =>
      chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ label, row }) => [label, row?.actions?.[0]!.label]));
    const [first, second, third] = items.map(({ key }) => key);
    list.change(second!, { length: 50 });
    expect(buttons()).toEqual([
      ['SMA 20', `${first} SMA 20`],
      ['SMA 50', `${second} SMA 50`],
      ['RSI: error', `${third} RSI 14`],
    ]);
    isShown = false;
    expect(buttons()).toEqual([
      [undefined, undefined],
      [undefined, undefined],
      ['RSI: error', `${third} RSI 14`],
    ]);
    chart.frame({ bars })[1]!.layers[0]!.row!.actions![0]!.run(element('button'));
    expect(buttons()).toHaveLength(2);
  });

  test('the title has the name in the language of the chart and the numbers, without the widths of lines', () => {
    const text: Parameters<typeof titleOf>[1] = (english, values) =>
      translate({ texts: { MACD: 'Zbieżność' } }, english, values);
    expect(titleOf(newList([macd]).add('macd', { fast: 5 }) as ActiveItem, text)).toBe('Zbieżność 5 26 9');
  });

  test('the title writes decimals as the language does, and nothing between the thousands', () => {
    const length = { type: 'number', label: 'Length', default: 2.5 };
    const half = defineIndicator({
      ...sma,
      id: 'half',
      name: 'Half',
      inputs: { ...sma.inputs, length },
      warmup: () => 0,
      calculate: (bars: readonly Bar[]) => ({ value: bars.map(({ close }) => close) }),
    } as unknown as Indicator);
    const title = (length: number, locale?: string) =>
      titleOf(newList([half]).add('half', { length }) as ActiveItem, String, locale);
    expect([title(2.5, 'en-US'), title(2.5, 'pl'), title(12500.25, 'de'), title(-0.5, 'pl')]).toEqual([
      'Half 2.5',
      'Half 2,5',
      'Half 12500,25',
      'Half -0,5',
    ]);
    const module = indicators({ available: [half], initial: [{ id: 'half' }] });
    const labels = (...before: ReturnType<typeof language>[]) =>
      new IndicatorChart(...before, module).frame({ bars }).flatMap(({ layers }) => layers.map(({ label }) => label));
    expect([labels(), labels(language(pl))]).toEqual([['Half 2.5'], ['Half 2,5']]);
  });

  test('a row has the same key when its numbers change and when it fails, so that its buttons stay', () => {
    const moody = defineIndicator({
      ...sma,
      id: 'moody',
      calculate(bars, inputs, about) {
        if (inputs.length === 13) {
          throw new Error('boom');
        }
        return sma.calculate(bars, inputs, about);
      },
    });
    const list = newList([moody]);
    const { key } = list.add('moody');
    const chart = new IndicatorChart(
      fakeModule(
        'keyed',
        (own) =>
          showIndicators(
            own,
            list,
            { isShown: () => true, actions: () => undefined, canRemove: () => true, remove() {}, reload() {} },
            { clock: new FakeClock(), random: () => 0.5 },
          ).end,
      ),
    );
    const rows = () => chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ row }) => [row!.label, row!.key]));
    expect(rows()).toEqual([['SMA 20', 'moody']]);
    list.change(key, { length: 50 });
    expect(rows()).toEqual([['SMA 50', 'moody']]);
    list.change(key, { length: 13 });
    expect(rows()).toEqual([['SMA: error', 'moody']]);
  });
});
