// The list as a setting of the chart: what is stored, under which keys, and what comes back.
import { describe, expect, test, vi } from 'vitest';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import {
  ema,
  macd,
  rsi,
  sma,
  type ActiveIndicator,
  type AnyIndicator,
  type IndicatorsApi,
  type IndicatorsOptions,
} from '../../../src/indicators.ts';
import { readActive, startingList } from '../../../src/indicators/stored-list.ts';
import { legendRows } from '../../../src/legend-rows.ts';
import type { ModuleSettings } from '../../../src/module-types.ts';
import { element, fakeModule } from '../../helpers/fake-module.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const available = [sma, ema, rsi, macd];
const bars = barsOf(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i)));
const keysOf = (list: readonly ActiveIndicator[]) => list.map(({ key }) => key);
const NEW = expect.stringMatching(/^[\w-]{16}$/);

type Settings = ModuleSettings<{ active: readonly ActiveIndicator[] }>;

/** The module on a chart, the API of it, and its settings as another tab or an opened layout changes them. */
function chartWith(options: Partial<IndicatorsOptions> = {}, ...before: ReturnType<typeof language>[]) {
  const module = indicators({ available, ...options });
  let settings!: Settings;
  const { attach } = module;
  const spied = {
    ...module,
    attach: (chart: Parameters<typeof attach>[0]) => ((settings = chart.settings), attach(chart)),
  };
  const chart = new IndicatorChart(...before, spied);
  const { host } = chart.fake;
  return {
    chart,
    module: spied,
    host,
    settings,
    get api() {
      return host.apis.indicators as IndicatorsApi;
    },
    rows: () => chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ row }) => row!)),
    labels: () => chart.frame({ bars }).map(({ layers }) => layers.map(({ label }) => label)),
    stored: () => host.kept.saved.layout?.indicators?.active as readonly ActiveIndicator[] | undefined,
  };
}

describe('readActive', () => {
  test('a key comes from the place, always the same one, and a list with keys goes through unchanged', () => {
    const list = [{ id: 'sma' }, null, { id: 'sma' }];
    expect(keysOf(readActive(list))).toEqual(['sma~0', 'sma~2']);
    expect(readActive(list)).toEqual(readActive(list));
    const read = readActive(list);
    expect(readActive(read)).toEqual(read);
    readActive(read).forEach((entry, i) => expect(entry).toBe(read[i]));
  });

  test('a key that is there twice, or is no text', () => {
    const list = [
      { id: 'sma', key: 'a' },
      { id: 'rsi', key: 'a' },
      { id: 'ema', key: 5 },
      { id: 'x', key: 'rsi~1' },
      { id: 'x', key: 'x~5' },
      { id: 'x' },
    ];
    expect(keysOf(readActive(list))).toEqual(['a', 'rsi~1', 'ema~2', 'x~3', 'x~5', 'x~5~']);
  });

  test('what we do not know goes through unchanged, garbage does not', () => {
    const unknown = { id: 'vwap', key: 'k', inputs: { a: [1] }, color: 'x' };
    const list = [unknown, 5, 'sma', {}, { id: '' }, { id: 5 }, [], { id: 'sma', key: 'l', inputs: 5 }];
    expect(JSON.stringify(readActive(list))).toBe(JSON.stringify([unknown, list.at(-1)]));
    for (const wrong of [{}, null, 'sma', undefined]) {
      expect(() => readActive(wrong)).toThrow('have to be a list');
    }
  });
});

test('startingList: places and flaws, and it never throws', () => {
  const list = startingList([null, { id: 'sma' }, { id: 'rsi', inputs: { length: 5n } }, { id: 'ema' }]);
  expect([keysOf(list.active), list.places, list.flaws.map(({ at }) => at)]).toEqual([
    ['sma~1', 'ema~3'],
    [1, 3],
    [0, 2],
  ]);
  for (const wrong of [() => [], null, 5, {}]) {
    expect(startingList(wrong)).toEqual({
      active: [],
      places: [],
      flaws: [{ at: -1, why: new TypeError('"initial" has to be a list') }],
    });
  }
});

describe('what is stored', () => {
  test('nothing until something changes, then the whole list, with the others to the letter', () => {
    const { api, settings, stored } = chartWith({ initial: [{ id: 'sma' }, { id: 'rsi' }] });
    expect([settings.from.active, stored()]).toEqual(['page', undefined]);
    api.add({ id: 'ema' });
    expect(settings.from.active).toBe('layout');
    expect(stored()).toEqual([
      { id: 'sma', key: 'sma~0' },
      { id: 'rsi', key: 'rsi~1' },
      { id: 'ema', key: NEW, inputs: expect.any(Object) },
    ]);
  });

  test('ten entries that nobody knows, and a field of a newer version, go through ten changes', () => {
    const strange = Array.from({ length: 10 }, (_, i) => ({
      id: `x${i}`,
      key: `k${i}`,
      inputs: { deep: [i] },
      more: { i },
    }));
    const initial = [{ id: 'sma', key: 'own', hidden: true }, ...strange] as unknown as ActiveIndicator[];
    const { api, stored } = chartWith({ initial });
    for (let length = 1; length <= 10; length++) {
      api.change(api.active[0]!, { inputs: { length } });
    }
    const [own, ...others] = stored()!;
    expect(own).toMatchObject({ id: 'sma', key: 'own', hidden: true, inputs: { length: 10 } });
    expect(JSON.stringify(others)).toBe(JSON.stringify(strange));
  });

  test('what does not fit throws, and nothing is stored', () => {
    const { api, stored } = chartWith();
    expect(() => api.add({ id: 'sma', inputs: { length: 0 } })).toThrow(RangeError);
    expect(() => api.add({ id: 'vwap' })).toThrow(RangeError);
    expect(stored()).toBeUndefined();
  });

  test('the list is fixed by the page: a change throws, and the chart stays', () => {
    const { api, host, labels, stored } = chartWith({ initial: [{ id: 'sma' }] });
    host.kept.setFixed(['indicators.active']);
    expect(() => api.add({ id: 'ema' })).toThrow('"active" is fixed by the page');
    expect(() => api.remove(api.active[0]!)).toThrow('"active" is fixed by the page');
    expect([labels(), stored(), api.canUndo]).toEqual([[['SMA 20']], undefined, null]);
  });
});

describe('a list from elsewhere', () => {
  test('goes by the key: what stays is the same layer', () => {
    const onChange = vi.fn();
    const { host, settings, labels } = chartWith({ initial: [{ id: 'sma' }, { id: 'rsi' }], onChange });
    const [layer] = host.panes[0]!.layers;
    settings.set({
      active: [
        { id: 'sma', key: 'sma~0', inputs: { length: 7 } },
        { id: 'macd', key: 'macd~9' },
      ],
    });
    expect(labels()).toEqual([['SMA 7'], ['MACD 12 26 9']]);
    expect(host.panes[0]!.layers[0]).toBe(layer);
    expect(onChange).toHaveBeenCalledOnce();
  });

  test('another key with the same id is another indicator, and another id under the same key too', () => {
    const { host, settings, labels } = chartWith({ initial: [{ id: 'sma' }] });
    const [layer] = host.panes[0]!.layers;
    settings.set({ active: [{ id: 'sma', key: 'b' }] });
    expect(host.panes[0]!.layers[0]).not.toBe(layer);
    settings.set({ active: [{ id: 'ema', key: 'b' }] });
    expect(labels()).toEqual([['EMA 20']]);
  });

  test('the module leaves and comes back: the same labels and keys, and nobody is told', () => {
    const onChange = vi.fn();
    const own = chartWith({ initial: [{ id: 'sma' }], onChange });
    own.api.change(own.api.active[0]!, { inputs: { length: 50 } });
    const before = own.api.active;
    own.host.set([]);
    own.host.set([own.module]);
    expect([own.labels(), own.api.active]).toEqual([[['SMA 50']], before]);
    expect(onChange).toHaveBeenCalledOnce();
  });

  test('another `initial` counts only for who has never changed the list', () => {
    const next = indicators({ available, initial: [{ id: 'macd' }] });
    const [never, changed] = [chartWith({ initial: [{ id: 'sma' }] }), chartWith({ initial: [{ id: 'sma' }] })];
    changed.api.add({ id: 'ema' });
    for (const { host } of [never, changed]) {
      host.set([next]);
    }
    expect([never.labels(), changed.labels()]).toEqual([[[], ['MACD 12 26 9']], [['SMA 20', 'EMA 20']]]);
  });

  test('inside of onChange: two that are added are both there, and each call returns its own', () => {
    const told: number[] = [];
    const own = chartWith({
      onChange: (active) => {
        told.push(active.length);
        if (active.length > 1) {
          return;
        }
        const added = [own.api.add({ id: 'ema' }), own.api.add({ id: 'rsi' })];
        expect(added.map(({ id }) => id)).toEqual(['ema', 'rsi']);
        own.api.change(added[0]!, { inputs: { length: 7 } });
      },
    });
    own.api.add({ id: 'sma' });
    expect(own.labels()).toEqual([['SMA 20', 'EMA 7'], ['RSI 14']]);
    expect(told).toEqual([1, 2, 3, 3]);
  });
});

describe('an entry that cannot be shown', () => {
  const VWAP = { id: 'vwap', inputs: { a: [1] }, color: 'x' } as unknown as ActiveIndicator;
  const initial = [VWAP, { id: 'sma' }, { id: 'sma', inputs: { length: 0 } }];
  const vwap = { ...sma, id: 'vwap', name: 'VWAP', validate: undefined };

  test('keeps its place, says why in its row, and has a button that takes it out', () => {
    const { api, rows } = chartWith({ initial, legend: false });
    const quiet = (text: string) => ({ text, kind: 'quiet' });
    const [unknown, , inputs] = rows();
    expect(unknown).toMatchObject({ label: 'vwap', always: true, note: quiet('not available here') });
    expect(inputs).toMatchObject({ label: 'SMA', always: true, note: quiet('its settings do not fit any more') });
    expect(unknown!.actions!.map(({ icon, label }) => [icon, label])).toEqual([['remove', 'Remove vwap']]);
    unknown!.actions![0]!.run(element('button'));
    expect(api.active.map(({ id }) => id)).toEqual(['sma', 'sma']);
  });

  test('the list is fixed by the page: no button, until it is not any more', () => {
    const { host, rows } = chartWith({ initial });
    host.kept.setFixed(['indicators.active']);
    expect(rows()[0]!.actions).toEqual([]);
    host.kept.setFixed([]);
    expect(rows()[0]!.actions).toHaveLength(1);
  });

  test('says it in the language of the chart', () => {
    expect(chartWith({ initial }, language(pl)).rows()[0]!.note!.text).toBe('niedostępne tutaj');
  });

  test('goes to onChange as it was saved, and to `active`', () => {
    const onChange = vi.fn<(active: readonly ActiveIndicator[]) => void>();
    const { api } = chartWith({ initial, onChange });
    api.add({ id: 'ema' });
    const [first, , third] = onChange.mock.lastCall![0];
    expect(JSON.stringify([first, third])).toBe(
      JSON.stringify([
        { ...VWAP, key: 'vwap~0' },
        { ...initial[2], key: 'sma~2' },
      ]),
    );
    expect(api.active[0]!.inputs).toEqual({ a: [1] });
    expect(chartWith({ initial: [{ id: 'vwap', inputs: 5 as never }] }).api.active[0]!.inputs).toEqual({});
  });

  test('cannot be changed, and can be removed, twice too', () => {
    const { api, labels } = chartWith({ initial });
    const [first] = api.active;
    expect(() => api.change(first!, { inputs: { a: 1 } })).toThrow(
      new RangeError('"vwap" is not shown, so it cannot be changed'),
    );
    api.remove(first!);
    api.remove(first!);
    expect(labels()).toEqual([['SMA 20', 'SMA']]);
  });

  test('is shown at its place as soon as it can be, with its key, and nobody is told', () => {
    const onChange = vi.fn();
    const { api, labels, rows, stored } = chartWith({
      initial: [{ id: 'vwap', inputs: { length: 3 } }, { id: 'sma' }],
      onChange,
    });
    const { key } = api.active[0]!;
    api.update({
      available: [
        ...available,
        { ...vwap, validate: ({ length }: { length: number }) => (length === 3 ? 'no' : null) },
      ] as never,
    });
    expect(rows()[0]!.note!.text).toBe('its settings do not fit any more');
    expect(labels()).toEqual([['VWAP', 'SMA 20']]);
    api.update({ available: [...available, vwap] as never });
    expect([labels(), api.active[0]!.key]).toEqual([[['VWAP 3', 'SMA 20']], key]);
    expect(rows()[0]!.note).toBeUndefined();
    expect([onChange.mock.calls, stored()]).toEqual([[], undefined]);
  });

  test('is reported once, with its place in the list that counts', () => {
    const { api, chart, host, module } = chartWith();
    host.kept.replace({
      layout: {
        indicators: {
          active: [
            { id: 'sma', key: 'a' },
            { id: 'vwap', key: 'b' },
          ],
        },
      },
    })();
    for (let length = 1; length <= 10; length++) {
      api.change(api.active[0]!, { inputs: { length } });
    }
    const report = 'Module "indicators": Entry 1 of the saved list is not shown: Unknown indicator: "vwap"';
    expect(chart.errors).toEqual([report]);
    host.set([]);
    host.set([module]);
    expect(chart.errors).toEqual([report, report]);
  });

  test('and once for each of them, however often the page changes what is available', () => {
    const { api, chart } = chartWith({ initial: [{ id: 'vwap' }, { id: 'sma' }, { id: 'other' }] as never });
    const both = [
      expect.stringContaining('Unknown indicator: "vwap"'),
      expect.stringContaining('Unknown indicator: "other"'),
    ];
    expect(chart.errors).toEqual(both);
    for (let i = 0; i < 3; i++) {
      api.update({ available: [...available] as never });
    }
    expect(chart.errors).toEqual(both);
  });

  test('the reports come in the order of `initial`', () => {
    const { chart } = chartWith({ initial: [{ id: 'vwap' }, null, { id: 'macd', inputs: { fast: 30 } }] as never });
    expect(chart.errors.map((each) => /Entry \d of "initial" is [^:]+/.exec(each)![0])).toEqual([
      'Entry 0 of "initial" is not shown',
      'Entry 1 of "initial" is left out',
      'Entry 2 of "initial" is not shown',
    ]);
  });
});

describe('the next version of an indicator', () => {
  const INPUTS = { length: 80, color: '#112233', smooth: 5 };
  /** A chart with a saved list. */
  const savedWith = (next: AnyIndicator, inputs: object = INPUTS, options: Partial<IndicatorsOptions> = {}) => {
    const own = chartWith({ available: [sma, next], ...options });
    own.host.kept.replace({
      layout: {
        indicators: {
          active: [
            { id: 'sma', key: 'a' },
            { id: 'trend', key: 'b', inputs },
          ],
        },
      },
    })();
    return own;
  };
  const { length, color, width } = sma.inputs;
  const trend = {
    ...sma,
    id: 'trend',
    name: 'Trend',
    inputs: { length: { ...length, max: 50 }, color, width },
  } as AnyIndicator;

  test('is drawn with what still fits. onError hears once what was dropped, and the list stays as it was saved', () => {
    const { api, chart, labels, stored } = savedWith(trend);
    expect(labels()).toEqual([['SMA 20', 'Trend 20']]);
    expect(api.active[1]!.inputs).toEqual({ length: 20, color: '#112233', width: 1.5 });
    const report =
      'Module "indicators": Entry 1 of the saved list is shown with defaults for what does not fit: "trend" does not take these inputs: length: 80 (At most 50), smooth: 5 (Unknown setting)';
    expect(chart.errors).toEqual([report]);
    for (let length = 1; length <= 5; length++) {
      api.change(api.active[0]!, { inputs: { length } });
    }
    expect(stored()![1]!.inputs).toEqual(INPUTS);
    api.change(api.active[1]!, { inputs: { length: 30 } });
    expect(stored()![1]!.inputs).toEqual({ length: 30, color: '#112233', width: 1.5 });
    expect(chart.errors).toEqual([report]);
  });

  test('`read` takes over an input with a new name, and one that throws costs only its own row', () => {
    const { chart, labels } = savedWith(
      {
        ...trend,
        read: (saved: Record<string, unknown>) => ({ ...saved, length: saved.period ?? saved.length }),
      } as AnyIndicator,
      { period: 44 },
    );
    expect([labels(), chart.errors]).toEqual([[['SMA 20', 'Trend 44']], []]);
    const broken = savedWith({
      ...trend,
      read: () => {
        throw new Error('no');
      },
    } as AnyIndicator);
    expect(broken.labels()).toEqual([['SMA 20', 'Trend']]);
    expect(broken.chart.errors).toEqual(['Module "indicators": Entry 1 of the saved list is not shown: no']);
  });

  test('`initial` and add stay strict: a mistake there is one of the page', () => {
    const { api, rows, chart } = chartWith({ available: [trend], initial: [{ id: 'trend', inputs: INPUTS }] });
    expect(rows()[0]!.note!.text).toBe('its settings do not fit any more');
    expect(chart.errors[0]).toContain('Entry 0 of "initial" is not shown');
    expect(() => api.add({ id: 'trend', inputs: INPUTS })).toThrow('length: 80 (At most 50)');
  });
});

describe('the order on the chart', () => {
  const own = { ...rsi, id: 'own' };

  test('an entry in the middle that is shown now stands between its neighbors, whose layers are the same', () => {
    const { api, host, labels } = chartWith({ initial: [{ id: 'sma' }, { id: 'own' }, { id: 'macd' }, { id: 'ema' }] });
    const [first, second] = [host.panes[0]!.layers, host.panes[1]!.layers];
    expect(labels()).toEqual([['SMA 20', 'own', 'EMA 20'], ['MACD 12 26 9']]);
    api.update({ available: [...available, own] as never });
    expect(labels()).toEqual([['SMA 20', 'EMA 20'], ['RSI 14'], ['MACD 12 26 9']]);
    expect([host.panes[0]!.layers[0], host.panes[0]!.layers[1], host.panes[2]!.layers[0]]).toEqual([
      first[0],
      first[2],
      second[0],
    ]);
    expect(host.panes[2]!.layers[0]).toBe(second[0]);
  });

  test('one that is removed takes its pane with it, and the others stay the same panes', () => {
    const { api, host } = chartWith({ initial: [{ id: 'sma' }, { id: 'rsi' }, { id: 'macd' }] });
    const [, , pane] = host.panes;
    api.remove(api.active[1]!);
    expect(host.panes).toHaveLength(2);
    expect(host.panes[1]).toBe(pane);
  });

  test('a list that is turned around', () => {
    const { host, settings, labels } = chartWith({
      initial: [{ id: 'rsi' }, { id: 'sma' }, { id: 'ema' }, { id: 'macd' }],
    });
    const layers = new Set(host.panes.flatMap(({ layers }) => layers));
    settings.set({ active: [...settings.now.active].reverse() });
    expect(labels()).toEqual([['EMA 20', 'SMA 20'], ['MACD 12 26 9'], ['RSI 14']]);
    expect(host.panes.flatMap(({ layers }) => layers).every((layer) => layers.has(layer))).toBe(true);
  });

  test('the module of somebody else keeps its layers', () => {
    const other = fakeModule(
      'other',
      ({ main }) => void main.addLayer({ draw() {}, legend: legendRows(() => ({ label: 'other', values: [] })) }),
    );
    const chart = new IndicatorChart(other, indicators({ available, initial: [{ id: 'sma' }] }));
    (chart.fake.host.apis.indicators as IndicatorsApi).add({ id: 'ema' });
    expect(chart.frame({ bars })[0]!.layers.map(({ label }) => label)).toEqual(['other', 'SMA 20', 'EMA 20']);
  });
});
