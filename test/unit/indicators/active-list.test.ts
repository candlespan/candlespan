import { describe, expect, test, vi } from 'vitest';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import {
  ema,
  macd,
  rsi,
  sma,
  type ActiveIndicator,
  type Available,
  type IndicatorsApi,
} from '../../../src/indicators.ts';
import { ActiveList } from '../../../src/indicators/active-list.ts';
import { defineIndicator } from '../../../src/indicators/define.ts';
import { barsOf, IndicatorChart, indicators, newList as listOf } from '../../helpers/indicator-chart.ts';

const available = [sma, ema, rsi, macd];
const bars = barsOf(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i)));
const newList = () => listOf(available);
const seen = ({ items }: ActiveList) => items.map(({ indicator, inputs }) => `${indicator.id} ${inputs.length}`);

/** The labels of the rows in every pane. */
const labels = (chart: IndicatorChart) => chart.frame({ bars }).map(({ layers }) => layers.map(({ label }) => label));

describe('ActiveList', () => {
  test('add takes the defaults, or inputs', () => {
    const list = newList();
    expect(list.items).toEqual([]);
    const added = [list.add('sma'), list.add('ema', { length: 50 })];
    expect(list.items).toEqual(added);
    expect(list.items).toEqual([
      {
        key: expect.stringMatching(/^[\w-]{16}$/),
        entry: expect.any(Object),
        indicator: sma,
        inputs: { length: 20, color: sma.inputs.color.default, width: 1.5 },
        source: null,
      },
      {
        key: expect.stringMatching(/^[\w-]{16}$/),
        entry: expect.any(Object),
        indicator: ema,
        inputs: { length: 50, color: ema.inputs.color.default, width: 1.5 },
        source: null,
      },
    ]);
  });

  test('the same indicator twice: each has its own key, also after one was removed', () => {
    const list = newList();
    list.add('sma');
    list.add('sma');
    const [first, second] = list.items;
    expect(first!.key).not.toBe(second!.key);
    list.change(second!.key, { length: 50 });
    expect(seen(list)).toEqual(['sma 20', 'sma 50']);
    list.remove(second!.key);
    list.add('sma', { length: 7 });
    expect(seen(list)).toEqual(['sma 20', 'sma 7']);
    expect([first!.key, second!.key]).not.toContain(list.items[1]!.key);
  });

  test('change keeps the place and the inputs that are not named, and refuses bad ones', () => {
    const list = newList();
    for (const id of ['sma', 'ema']) {
      list.add(id);
    }
    const { key } = list.items[0]!;
    list.change(key, { color: '#112233' });
    list.change(key, { length: 50 });
    expect(list.items[0]).toMatchObject({ key, indicator: sma, inputs: { length: 50, color: '#112233', width: 1.5 } });
    const before = list.entries;
    expect(() => list.change(key, { length: 0 })).toThrow('"sma" does not take these inputs: length: 0 (At least 1)');
    expect(() => list.add('sma', { length: 501 })).toThrow(
      '"sma" does not take these inputs: length: 501 (At most 500)',
    );
    expect(list.entries).toBe(before);
  });

  test('what is not there: an unknown id and key throw, removing twice does nothing', () => {
    const list = newList();
    expect(() => list.add('vwap')).toThrow(new RangeError('Unknown indicator: "vwap"'));
    list.add('sma');
    const { key } = list.items[0]!;
    list.remove(key);
    list.remove(key);
    expect(list.items).toEqual([]);
    expect(() => list.change(key, { length: 5 })).toThrow(RangeError);
  });

  test('a list that somebody has read never changes', () => {
    const list = newList();
    const none = list.items;
    list.add('sma');
    const one = list.items;
    list.change(one[0]!.key, { length: 50 });
    expect([none.length, one[0]!.inputs.length, list.items[0]!.inputs.length]).toEqual([0, 20, 50]);
  });

  test('watch hears of every change after it, until it is taken back, and not of what was refused or is no change', () => {
    const list = newList();
    list.add('sma');
    const heard = vi.fn(() => void seen(list));
    const unwatch = list.watch(heard);
    expect(heard).not.toHaveBeenCalled();
    list.add('ema');
    const { key } = list.items[0]!;
    list.change(key, { length: 5 });
    list.remove(key);
    expect(heard).toHaveBeenCalledTimes(3);
    list.remove(key);
    list.change(list.items[0]!.key, { length: 20 });
    expect(() => list.add('sma', { length: 0 })).toThrow(RangeError);
    expect(heard).toHaveBeenCalledTimes(3);
    unwatch();
    list.add('sma');
    expect(heard).toHaveBeenCalledTimes(3);
  });
});

describe('onChange', () => {
  /** The module on a chart, and its list, which the menu and the API will change. */
  function changing(onChange?: (active: readonly ActiveIndicator[]) => void) {
    const show = vi.spyOn(ActiveList.prototype, 'show');
    const chart = new IndicatorChart(indicators({ available, initial: [{ id: 'sma' }], onChange }));
    const list = show.mock.contexts[0] as ActiveList;
    show.mockRestore();
    return { chart, list, key: list.items[0]!.key };
  }

  test('gets the whole list after every change, but not for `initial`', () => {
    const saved: (readonly ActiveIndicator[])[] = [];
    const { chart, list, key } = changing((active) => saved.push(active));
    labels(chart);
    expect(saved).toEqual([]);
    list.change(key, { length: 50 });
    list.add('rsi');
    list.remove(key);
    const color = (each: typeof sma | typeof rsi) => ({ color: each.inputs.color.default, width: 1.5 });
    const added = { id: 'rsi', key: expect.stringMatching(/^[\w-]{16}$/), inputs: { length: 14, ...color(rsi) } };
    expect(saved).toEqual([
      [{ id: 'sma', key: 'sma~0', inputs: { length: 50, ...color(sma) } }],
      [{ id: 'sma', key: 'sma~0', inputs: { length: 50, ...color(sma) } }, added],
      [added],
    ]);
    // It comes back from storage as `initial`, and nobody can reach into the chart with it.
    const again = new IndicatorChart(indicators({ available, initial: JSON.parse(JSON.stringify(saved[1])) }));
    expect(labels(again)).toEqual([['SMA 50'], ['RSI 14']]);
    saved[2]![0]!.inputs!.length = 3;
    expect(labels(chart)).toEqual([[], ['RSI 14']]);
  });

  test('one that throws is reported, and the change, the module and the next call go on', () => {
    const onChange = vi.fn(() => {
      throw new Error('The quota has been exceeded');
    });
    const { chart, list, key } = changing(onChange);
    list.change(key, { length: 50 });
    expect(labels(chart)).toEqual([['SMA 50']]);
    expect(chart.fake.host.failed).toEqual([]);
    expect(chart.errors).toEqual(['Module "indicators": "onChange" threw: The quota has been exceeded']);
    list.add('ema');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  test('one that changes the indicators itself hears of that after it has returned, so what it was given last is on the chart', () => {
    const stored: string[] = [];
    const calls: string[] = [];
    const onChange = (active: readonly ActiveIndicator[]) => {
      const ids = active.map(({ id }) => id).join();
      calls.push(`begin ${ids}`);
      if (active.length > 2) {
        list.remove(list.items.at(-1)!.key);
      }
      stored.push(ids);
      calls.push(`end ${ids}`);
    };
    const { chart, list } = changing(onChange);
    list.add('ema');
    list.add('rsi');
    expect(labels(chart)).toEqual([['SMA 20', 'EMA 20']]);
    expect(stored).toEqual(['sma,ema', 'sma,ema,rsi', 'sma,ema']);
    expect(calls).toEqual(stored.flatMap((ids) => [`begin ${ids}`, `end ${ids}`]));
  });

  test('one that throws after it has changed something still hears of that, and of what comes later', () => {
    const lengths: unknown[] = [];
    const { chart, list, key } = changing(([first]) => {
      lengths.push(first!.inputs!.length);
      if (first!.inputs!.length === 100) {
        return;
      }
      list.change(key, { length: 100 });
      throw new Error('boom');
    });
    list.change(key, { length: 500 });
    list.change(key, { length: 7 });
    expect(lengths).toEqual([500, 100, 7, 100]);
    expect(labels(chart)).toEqual([['SMA 100']]);
    expect(chart.errors).toEqual(Array(2).fill('Module "indicators": "onChange" threw: boom'));
  });

  test('one that never stops changing them is stopped with an error, and the next change is told again', () => {
    let isEndless = true;
    const onChange = vi.fn(([first]: readonly ActiveIndicator[]) => {
      if (isEndless) {
        list.change(key, { length: 1 + (Number(first!.inputs!.length) % 500) });
      }
    });
    const { chart, list, key } = changing(onChange);
    list.change(key, { length: 5 });
    expect(chart.errors).toEqual([
      'Module "indicators": "onChange" keeps changing the indicators, and is not called for the last change',
    ]);
    expect(chart.fake.host.failed).toEqual([]);
    isEndless = false;
    // What is stored is what is shown.
    const { active } = chart.fake.host.apis.indicators as IndicatorsApi;
    expect(labels(chart)).toEqual([[`SMA ${active[0]!.inputs.length}`]]);
    onChange.mockClear();
    list.change(key, { length: 9 });
    expect(onChange).toHaveBeenCalledOnce();
    expect(labels(chart)).toEqual([['SMA 9']]);
  });

  test('without one, a change is just a change', () => {
    const { chart, list, key } = changing();
    list.remove(key);
    expect([labels(chart), chart.errors]).toEqual([[[]], []]);
  });
});

describe('initial', () => {
  test('nothing by default', () => {
    const chart = new IndicatorChart(indicators({ available }));
    expect([labels(chart), chart.errors]).toEqual([[[]], []]);
  });

  test('missing inputs take defaults', () => {
    const chart = new IndicatorChart(
      indicators({ available, initial: [{ id: 'sma' }, { id: 'ema', inputs: { color: '#112233' } }] }),
    );
    expect(labels(chart)).toEqual([['SMA 20', 'EMA 20']]);
    expect(chart.frame({ bars })[0]!.layers[1]!.lines[0]!.color).toBe('#112233');
    expect(chart.errors).toEqual([]);
  });

  test('unknown ids and inputs that do not fit wait in the list, garbage is left out, all is reported and the rest is shown', () => {
    const initial = [
      { id: 'vwap' },
      { id: 'sma', inputs: { length: 0 } },
      { id: 'sma', inputs: { length: 50 } },
      { id: 'macd', inputs: { fast: 30 } },
      { id: 'ema', inputs: { lenght: 5 } },
      null,
      5,
      {},
      { id: 'sma', inputs: null },
      { id: 'sma', inputs: [5] },
      { id: 'sma', inputs: 'length' },
      { id: 'sma', inputs: 5 },
      { id: { toString: null } },
      { id: 'sma', inputs: { length: 5n } },
      { id: 'ema' },
    ];
    const chart = new IndicatorChart(indicators({ available, initial: initial as never }));
    expect(labels(chart)).toEqual([['vwap', 'SMA', 'SMA 50', 'MACD', 'EMA', 'SMA', 'SMA', 'SMA', 'SMA', 'EMA 20']]);
    expect(chart.fake.host.failed).toEqual([]);
    expect(chart.errors.filter((each) => each.includes('is not shown'))).toHaveLength(8);
    expect(chart.errors.filter((each) => each.includes('is left out'))).toHaveLength(5);
    expect(chart.fake.errors.every(({ code }) => code === 'module-error')).toBe(true);
    expect(chart.errors).toHaveLength(13);
    expect(chart.errors.slice(0, 4)).toEqual([
      'Module "indicators": Entry 0 of "initial" is not shown: Unknown indicator: "vwap"',
      'Module "indicators": Entry 1 of "initial" is not shown: "sma" does not take these inputs: length: 0 (At least 1)',
      'Module "indicators": Entry 3 of "initial" is not shown: "macd" does not take these inputs: The fast length has to be below the slow one',
      'Module "indicators": Entry 4 of "initial" is not shown: "ema" does not take these inputs: lenght: 5 (Unknown setting)',
    ]);
    expect(chart.errors.filter((error) => error.endsWith(': not an object'))).toHaveLength(3);
  });

  test('the page can go on with its own list: a chart starts with what was passed', () => {
    const initial: ActiveIndicator[] = [{ id: 'sma', inputs: { length: 50 } }];
    const module = indicators<Available>({ available, initial });
    const first = new IndicatorChart(module);
    initial.push({ id: 'rsi' });
    initial[0]!.inputs!.length = 5;
    initial[0]!.id = 'ema';
    expect([labels(first), labels(new IndicatorChart(module))]).toEqual([[['SMA 50']], [['SMA 50']]]);
  });

  test('the reasons for the developer are English on a Polish chart, all of them', () => {
    const initial = [{ id: 'sma', inputs: { length: 0, color: 'red' } } as const];
    const chart = new IndicatorChart(language(pl), indicators({ available, initial }));
    expect(chart.errors[0]).toContain('length: 0 (At least 1), color: "red" (Not a color like #e0a030)');
  });

  test.each([[{}], [null], ['sma'], [5], [() => []]])('a saved list that is no list: %j', (initial) => {
    const chart = new IndicatorChart(indicators({ available, initial: initial as never }));
    expect(labels(chart)).toEqual([[]]);
    expect(chart.errors).toEqual(['Module "indicators": "initial" has to be a list']);
  });

  test('one whose validate throws waits, the others go on', () => {
    const picky = defineIndicator({
      ...sma,
      id: 'picky',
      validate: ({ length }) => {
        if (length === 7) {
          throw new Error('seven');
        }
        return null;
      },
    });
    const initial = [{ id: 'picky', inputs: { length: 7 } }, { id: 'picky' }, { id: 'ema' }] as const;
    const chart = new IndicatorChart(indicators({ available: [picky, ema], initial }));
    expect(labels(chart)).toEqual([['SMA', 'SMA 20', 'EMA 20']]);
    expect(chart.errors).toEqual(['Module "indicators": Entry 0 of "initial" is not shown: seven']);
  });

  test('charts that share the module have their own lists', () => {
    const module = indicators({ available, initial: [{ id: 'rsi' }] });
    const [a, b] = [new IndicatorChart(module), new IndicatorChart(module)];
    expect([labels(a), labels(b)]).toEqual([
      [[], ['RSI 14']],
      [[], ['RSI 14']],
    ]);
    const { active, change } = a.fake.host.apis.indicators as IndicatorsApi;
    change(active[0]!, { inputs: { length: 7 } });
    a.fake.host.set([]);
    expect([labels(a), labels(b)]).toEqual([[[]], [[], ['RSI 14']]]);
    // What was set on a chart is still there when the module comes back.
    a.fake.host.set([module]);
    expect(labels(a)).toEqual([[], ['RSI 7']]);
  });
});
