import { describe, expect, test } from 'vitest';
import { ema, macd, rsi, sma, type ActiveIndicator, type Available } from '../../../src/indicators.ts';
import type { ActiveList } from '../../../src/indicators/active-list.ts';
import { defineIndicator, type Indicator } from '../../../src/indicators/define.ts';
import { showIndicators } from '../../../src/indicators/show.ts';
import type { ModuleChart } from '../../../src/module-types.ts';
import { language } from '../../../src/i18n.ts';
import { pl } from '../../helpers/pl.ts';
import type { Bar } from '../../../src/types.ts';
import { bar, generateBars } from '../../helpers/bars.ts';
import { fakeModule } from '../../helpers/fake-module.ts';
import { FakeClock } from '../../helpers/fake-clock.ts';
import { about, barsOf, IndicatorChart, indicators, newList } from '../../helpers/indicator-chart.ts';

const { NaN: none } = Number;

const chartOf = (...initial: ActiveIndicator[]) =>
  new IndicatorChart(indicators<Available>({ available: [sma, ema, rsi, macd], initial }));

/** The values of the only line of the only indicator. */
const lineOf = (chart: IndicatorChart, bars: readonly Bar[], complete?: boolean, pane = 0) =>
  chart.frame({ bars, complete })[pane]!.layers[0]!.lines[0]!.values;

const first = (values: readonly number[]) => values.findIndex((value) => !Number.isNaN(value));

describe('values', () => {
  test('values before warmup are gaps unless complete', () => {
    const bars = generateBars(300);
    const cases: [ActiveIndicator, history: number, complete: number, pane: number][] = [
      [{ id: 'sma', inputs: { length: 10 } }, 9, 9, 0],
      [{ id: 'ema', inputs: { length: 10 } }, 80, 9, 0],
      [{ id: 'rsi', inputs: { length: 10 } }, 120, 10, 1],
      [{ id: 'macd', inputs: { fast: 5, slow: 10, signal: 4 } }, 100, 9, 1],
    ];
    for (const [item, history, whole, pane] of cases) {
      const chart = chartOf(item);
      const loading = lineOf(chart, bars, false, pane);
      expect([item.id, first(loading), chart.frame({ bars })[pane]!.layers[0]!.history]).toEqual([
        item.id,
        history,
        history,
      ]);
      const complete = lineOf(chart, bars, true, pane);
      expect([item.id, first(complete)]).toEqual([item.id, whole]);
      expect(complete.slice(history)).toEqual(loading.slice(history));
    }
  });

  test('loading older bars never moves a shown value by more than 0.01% of the price', () => {
    const bars = generateBars(2000, { seed: 7 });
    const chart = chartOf({ id: 'ema', inputs: { length: 200 } }, { id: 'macd' });
    /** Every line and column by the time of its bar. */
    const shown = (count: number) => {
      const [main, own] = chart.frame({ bars: bars.slice(-count), complete: count === bars.length });
      const lines = [...main!.layers[0]!.lines, ...own!.layers[0]!.lines].map(({ values }) => values);
      const columns = Array<number>(count).fill(none);
      for (const { x, width, height } of own!.layers[0]!.rects) {
        columns[Math.round(x + width / 2)] = height;
      }
      return [...lines, columns];
    };
    const final = shown(bars.length);
    const compared = final.map(() => 0);
    let worst = 0; // one `expect` at the end: 100,000 of them take seconds
    for (let count = 20; count < bars.length; count += 20) {
      shown(count).forEach((values, line) =>
        values.forEach((value, i) => {
          if (Number.isNaN(value)) {
            return;
          }
          compared[line]!++;
          const at = bars.length - count + i;
          worst = Math.max(worst, Math.abs(value - final[line]![at]!) / bars[at]!.close);
        }),
      );
    }
    expect(worst).toBeLessThan(1e-4);
    for (const count of compared) {
      expect(count).toBeGreaterThan(3000);
    }
  });

  test('loading older bars never moves a shown RSI by more than a tenth, also when the price stood still', () => {
    const moving = generateBars(400, { seed: 3 });
    const { close } = moving.at(-1)!;
    // 300 bars without a trade, then it goes on. RSI 14 waits for 168.
    const bars = [
      ...moving,
      ...barsOf(Array<number>(300).fill(close)),
      ...generateBars(300, { seed: 4 }).map((each) => ({ ...each, close: each.close - 100 + close })),
    ].map((each, i) => ({ ...each, time: i * 60_000 }));
    const chart = chartOf({ id: 'rsi' });
    const final = lineOf(chart, bars, true, 1);
    let [compared, worst] = [0, 0];
    for (let count = 20; count < bars.length; count += 20) {
      lineOf(chart, bars.slice(-count), false, 1).forEach((value, i) => {
        if (Number.isNaN(value)) {
          return;
        }
        compared++;
        worst = Math.max(worst, Math.abs(value - final[bars.length - count + i]!));
      });
    }
    expect(worst).toBeLessThan(0.1);
    expect(compared).toBeGreaterThan(10_000);
  });

  test('one tick changes only what depends on the last bar, and a new bar keeps the others', () => {
    const bars = generateBars(100);
    const last = bars.at(-1)!;
    for (const [id, pane] of [
      ['sma', 0],
      ['ema', 0],
      ['rsi', 1],
      ['macd', 1],
    ] as const) {
      const chart = chartOf({ id });
      const before = lineOf(chart, bars, true, pane);
      const ticked = lineOf(chart, [...bars.slice(0, -1), { ...last, close: last.close + 1 }], true, pane);
      expect(ticked.slice(0, -1)).toEqual(before.slice(0, -1));
      expect(ticked.at(-1)).not.toBe(before.at(-1));
      const longer = lineOf(chart, [...bars, { ...last, time: last.time + 60_000 }], true, pane);
      expect(longer.slice(0, -1)).toEqual(before);
      expect(longer.at(-1)).not.toBeNaN();
    }
  });

  test('another symbol: nothing of the old one is left, also with fewer bars than it needs', () => {
    const chart = chartOf({ id: 'sma', inputs: { length: 3 } });
    expect(lineOf(chart, barsOf([1, 2, 3, 4]))).toEqual([none, none, 2, 3]);
    expect(lineOf(chart, barsOf([60, 70, 80]))).toEqual([none, none, 70]);
    const [{ layers }] = chart.frame({ bars: barsOf([5, 5]) }) as [ReturnType<IndicatorChart['frame']>[0]];
    expect(layers[0]).toMatchObject({ range: null, texts: ['–'] });
    expect(layers[0]!.lines[0]!.values).toEqual([none, none]);
  });

  test('what is no finite number is a gap, never a 0', () => {
    const odd = [1, null, undefined, '4', Infinity, -Infinity, NaN, 8];
    const mine = defineIndicator({ ...sma, calculate: () => ({ value: odd as number[] }) });
    const chart = new IndicatorChart(indicators({ available: [mine], initial: [{ id: 'sma' }] }));
    const [pane] = chart.frame({ bars: barsOf(odd.map(() => 5)) });
    expect(pane!.layers[0]!.lines[0]!.values).toEqual([1, none, none, none, none, none, none, 8]);
    expect(pane!.layers[0]!.range).toEqual({ min: 1, max: 8 });
  });

  test('null in a list of calculate is no value and no 0', () => {
    const mine = defineIndicator({ ...sma, calculate: () => ({ value: [null, 0] }) });
    const chart = new IndicatorChart(indicators({ available: [mine], initial: [{ id: 'sma' }] }));
    expect(lineOf(chart, barsOf([5, 5]))).toEqual([none, 0]);
  });

  test('what calculate returned can be used again by it: the chart has its own copy', () => {
    const own: number[] = [];
    const mine = defineIndicator({
      ...sma,
      calculate(bars) {
        own.length = 0;
        own.push(...bars.map(({ close }) => close));
        return { value: own };
      },
    });
    const chart = new IndicatorChart(indicators({ available: [mine], initial: [{ id: 'sma' }] }));
    const bars = barsOf([1, 2]);
    lineOf(chart, bars);
    own[0] = 99;
    expect(lineOf(chart, bars)).toEqual([1, 2]);
  });
});

describe('drawing', () => {
  const bars = barsOf([1, 2, 3, 4, 5, 6, 7, 8]);

  test('a line has the color and the width of its inputs, and goes on to the bars next to the visible ones', () => {
    const chart = chartOf({ id: 'sma', inputs: { length: 1, color: '#123456', width: 3 } });
    const [main] = chart.frame({ bars, from: 2, to: 5 });
    expect(main!.layers[0]!.lines).toEqual([{ values: [none, 2, 3, 4, 5, 6, 7, none], width: 3, color: '#123456' }]);
    // Only what is visible has to fit on the axis.
    expect(main!.layers[0]!.range).toEqual({ min: 3, max: 6 });
    for (const [closes, range] of [
      [[-3, -2], { min: -3, max: -2 }],
      [[5, 5], { min: 5, max: 5 }],
    ] as const) {
      expect(chart.frame({ bars: barsOf(closes) })[0]!.layers[0]!.range).toEqual(range);
    }
  });

  test('a single value between two gaps is a dot, and no other is', () => {
    const dots = (chart: IndicatorChart, bars: readonly Bar[]) => chart.frame({ bars })[0]!.layers[0]!.dots;
    const chart = chartOf({ id: 'sma', inputs: { length: 60, width: 3, color: '#123456' } });
    expect(dots(chart, barsOf(Array(60).fill(5)))).toEqual([{ x: 59, y: 5, width: 3, color: '#123456' }]);
    expect(dots(chart, barsOf(Array(61).fill(5)))).toEqual([]);
    const holes = defineIndicator({ ...sma, calculate: () => ({ value: [1, NaN, 2, NaN, 3, 4, NaN, 5] }) });
    const other = new IndicatorChart(indicators({ available: [holes], initial: [{ id: 'sma' }] }));
    expect(dots(other, barsOf(Array(8).fill(5))).map(({ x, y }) => [x, y])).toEqual([
      [0, 1],
      [2, 2],
      [7, 5],
    ]);
    // At the edge of what is visible the line goes on, so 4 is no dot.
    expect(other.frame({ bars: barsOf(Array(8).fill(5)), from: 5, to: 5 })[0]!.layers[0]!.dots).toEqual([]);
  });

  test('a plot without a width input has the width that the others start with', () => {
    const mine = defineIndicator({ ...sma, plots: { value: { type: 'line', color: 'color' } } });
    const chart = new IndicatorChart(indicators({ available: [mine], initial: [{ id: 'sma', inputs: { width: 5 } }] }));
    const [line] = chart.frame({ bars })[0]!.layers[0]!.lines;
    expect(line!.width).toBe(sma.inputs.width.default);
  });

  const sign = defineIndicator({
    id: 'sign',
    name: 'Sign',
    inputs: {},
    warmup: () => 0,
    pane: 'own',
    plots: { value: { type: 'columns' } },
    calculate: (bars) => ({ value: bars.map(({ close }) => close - 5) }),
  });

  test('columns go from the zero line, in the up and down colors of the theme by sign', () => {
    const chart = new IndicatorChart(indicators({ available: [sign], initial: [{ id: 'sign' }] }));
    const layer = chart.frame({ bars: barsOf([8, 3, 5]) })[1]!.layers[0]!;
    expect(layer.rects.map(({ x, width, ...rest }) => ({ center: x + width / 2, ...rest }))).toEqual([
      { center: 0, y: 0, height: 3, color: '#00ff00' },
      { center: 1, y: 0, height: -2, color: '#ff0000' },
      { center: 2, y: 0, height: 0, color: '#00ff00' },
    ]);
    for (const { width } of layer.rects) {
      expect(width).toBeCloseTo(0.7);
    }
    expect(chart.frame({ bars: barsOf([8, 3]), at: 0 })[1]!.layers[0]!.row!.values).toEqual([
      { text: '~3', color: '#00ff00' },
    ]);
    expect(chart.frame({ bars: barsOf([8, 3]), at: 1 })[1]!.layers[0]!.row!.values).toEqual([
      { text: '~-2', color: '#ff0000' },
    ]);
    expect(chart.frame({ bars: barsOf([8, 5]) })[1]!.layers[0]!.row!.values).toEqual([
      { text: '~0', color: '#00ff00' },
    ]);
    expect(chart.frame({ bars: barsOf([8, NaN, 8]) })[1]!.layers[0]!.rects).toHaveLength(2);
  });

  test('the zero line of columns is always on the axis, but not without any column', () => {
    const chart = new IndicatorChart(indicators({ available: [sign], initial: [{ id: 'sign' }] }));
    const range = (closes: number[]) => chart.frame({ bars: barsOf(closes) })[1]!.layers[0]!.range;
    expect(range([8, 7])).toEqual({ min: 0, max: 3 });
    expect(range([1, 2])).toEqual({ min: -4, max: 0 });
    expect(range([NaN, NaN])).toBeNull();
  });

  test('an own pane has range, levels and decimals', () => {
    const chart = chartOf({ id: 'rsi' }, { id: 'macd' });
    const [main, strength, trend] = chart.frame({ bars: generateBars(60) });
    expect([main!.layers.length, strength!.range, trend!.range]).toEqual([0, { min: 0, max: 100 }, undefined]);
    expect(strength!.format!(47.25)).toBe('47.3');
    expect(strength!.layers[0]!.texts).toEqual([expect.stringMatching(/^\d+\.\d$/)]);
    // Without decimals the pane keeps the format of the chart.
    expect(trend!.format).toBeUndefined();
    expect(trend!.layers[0]!.texts).toEqual(Array(3).fill(expect.stringMatching(/^~/)));
    // Dashes over the whole width of 16, below the line.
    const dash = (x: number, y: number) => ({ x, y, width: 4, height: 1, color: '#0000ff' });
    expect(strength!.layers[0]!.rects).toEqual([dash(0, 30), dash(8, 30), dash(0, 70), dash(8, 70)]);
  });

  test('numbers of an own pane follow the language, also when it changes', () => {
    const module = indicators({ available: [rsi], initial: [{ id: 'rsi' }] });
    const chart = new IndicatorChart(language({ locale: 'en-US' }), module);
    const texts = () => chart.frame({ bars: barsOf([1, 2, 3, 2, 2, 1]), at: 5 })[1]!.format!(1234.5);
    expect(texts()).toBe('1,234.5');
    chart.fake.host.set([module, language({ locale: 'de' })]);
    expect(texts()).toBe('1.234,5');
  });
});

describe('legend', () => {
  const bars = generateBars(60);
  const labels = (chart: IndicatorChart) =>
    chart.frame({ bars }).flatMap(({ layers }) => layers.map(({ label }) => label));

  test('"SMA 50", "MACD 12 26 9", values in the format of the pane', () => {
    const chart = chartOf({ id: 'sma', inputs: { length: 50, width: 4 } }, { id: 'macd' });
    expect(labels(chart)).toEqual(['SMA 50', 'MACD 12 26 9']);
    const closes = bars.slice(-50).map(({ close }) => close);
    const { row } = chart.frame({ bars })[0]!.layers[0]!;
    expect(row!.values).toHaveLength(1);
    const [{ text, color }] = row!.values as [{ text: string; color: string }];
    // The main pane of the fake chart puts a $ before every price.
    expect(Number(text.slice(1))).toBeCloseTo(closes.reduce((a, b) => a + b) / 50, 9);
    expect([text[0], color]).toEqual(['$', sma.inputs.color.default]);
  });

  test('the values are those of the asked bar, in the order of the plots, with a dash for none', () => {
    const chart = chartOf({ id: 'macd', inputs: { fast: 2, slow: 3, signal: 2 } });
    const at = (index: number) => chart.frame({ bars: barsOf([3, 6, 9, 6, 3]), at: index })[1]!.layers[0]!.row!.values;
    expect(at(1).map(({ text }) => text)).toEqual(['–', '–', '–']);
    expect(at(2).map(({ text }) => text)).toEqual(['–', '~1.5', '–']);
    const [histogram, line, signal] = at(3);
    expect([histogram, line, signal]).toEqual([
      { text: '~-0.5', color: '#ff0000' },
      { text: '~0.5', color: macd.inputs.macdColor.default },
      { text: '~1', color: macd.inputs.signalColor.default },
    ]);
  });

  test('in Polish', () => {
    const broken = defineIndicator({ ...rsi, name: 'Length', calculate: () => ({}) });
    const module = indicators({ available: [sma, broken], initial: [{ id: 'sma' }, { id: 'rsi' }] });
    const chart = new IndicatorChart(language(pl), module);
    expect(labels(chart)).toEqual(['SMA 20', 'Długość: błąd']);
  });
});

describe('one indicator that throws', () => {
  const bars = generateBars(60);
  const boom = () => {
    throw new Error('boom');
  };

  const broken: Record<string, [Partial<Indicator>, string]> = {
    calculate: [{ calculate: boom }, 'boom'],
    warmup: [{ warmup: boom }, 'boom'],
    'a warmup that is no number': [{ warmup: () => NaN }, 'warmup has to give a number from 0 on, not NaN'],
    'a negative warmup': [{ warmup: () => -1 }, 'warmup has to give a number from 0 on, not -1'],
    'a missing plot': [{ calculate: () => ({}) }, 'calculate gave nothing for the plot "value"'],
    'nothing at all': [{ calculate: () => undefined as never }, 'undefined'],
    'a promise': [{ calculate: (async () => ({ value: [] })) as never }, 'calculate gave nothing for the plot "value"'],
    'a result that is too short': [
      { calculate: (all) => ({ value: all.slice(1).map(() => 1) }) },
      'calculate gave 59 values for 60 bars',
    ],
    'a result that is too long': [
      { calculate: (all) => ({ value: [1, ...all.map(() => 1)] }) },
      'calculate gave 61 values for 60 bars',
    ],
  };
  for (const [title, [change, message]] of Object.entries(broken)) {
    test(`${title}: it shows "RSI: error", the others go on`, () => {
      const available = [sma, defineIndicator({ ...rsi, ...change } as Indicator), macd];
      const initial = available.map(({ id }) => ({ id }));
      const chart = new IndicatorChart(indicators({ available, initial }));
      for (let frame = 0; frame < 3; frame++) {
        // New bars every time, as live prices are.
        const [main, own, last] = chart.frame({ bars: [...bars] });
        expect(own!.layers[0]).toMatchObject({
          lines: [],
          rects: [],
          range: null,
          row: { label: 'RSI: error', values: [] },
        });
        expect([main, last].map((pane) => pane!.layers[0]!.label)).toEqual(['SMA 20', 'MACD 12 26 9']);
        expect(main!.layers[0]!.lines[0]!.values.at(-1)).not.toBeNaN();
      }
      // Once, and not with every price.
      expect(chart.errors).toHaveLength(1);
      expect(chart.errors[0]).toContain(`Module "indicators": Indicator "rsi" failed: `);
      expect(chart.errors[0]).toContain(message);
      expect(chart.fake.host.failed).toEqual([]);
    });
  }

  test('no old value stays, it comes back by itself, and a second failure is reported again', () => {
    const picky = defineIndicator({
      ...sma,
      calculate(all) {
        if (all.at(-1)!.close === 13) {
          boom();
        }
        return { value: all.map(({ close }) => close) };
      },
    });
    const chart = new IndicatorChart(indicators({ available: [picky], initial: [{ id: 'sma' }] }));
    const frame = (...closes: number[]) => chart.frame({ bars: barsOf(closes) })[0]!.layers[0]!;
    expect(frame(1, 2)).toMatchObject({ label: 'SMA 20', texts: ['$2'] });
    expect(frame(1, 13)).toMatchObject({ label: 'SMA: error', texts: [], lines: [], range: null });
    expect(chart.fake.errors[0]!.cause).toMatchObject({ cause: { message: 'boom' } });
    expect(frame(1, 14)).toMatchObject({ label: 'SMA 20', texts: ['$14'] });
    frame(1, 13);
    expect(chart.errors).toHaveLength(2);
  });

  test('an indicator that writes into the bars or its inputs is an error of its own', () => {
    const frozen = bars.map((each) => Object.freeze({ ...each }));
    for (const calculate of [
      (all: readonly Bar[]) => ((all[0] as Bar).close = 5),
      (_: readonly Bar[], inputs: object) => Object.assign(inputs, { length: 5 }),
    ]) {
      const mine = defineIndicator({ ...ema, calculate: calculate as never });
      const chart = new IndicatorChart(indicators({ available: [mine, sma], initial: [{ id: 'ema' }, { id: 'sma' }] }));
      expect(chart.frame({ bars: frozen })[0]!.layers.map(({ label }) => label)).toEqual(['EMA: error', 'SMA 20']);
    }
  });
});

describe('changes of the list', () => {
  const bars = barsOf(Array.from({ length: 60 }, (_, i) => i));

  /** A chart that shows a list, as the menu and the API will change it. */
  function live() {
    let list!: ActiveList;
    const module = fakeModule('live', (chart: ModuleChart) => {
      list = newList([sma, ema, rsi, macd]);
      showIndicators(
        chart,
        list,
        { isShown: () => true, actions: () => undefined, canRemove: () => true, remove() {}, reload() {} },
        { clock: new FakeClock(), random: () => 0.5 },
      );
    });
    const chart = new IndicatorChart(module);
    const labels = () => chart.frame({ bars }).map(({ layers }) => layers.map(({ label }) => label));
    return { chart, list, labels, key: (at: number) => list.items[at]!.key };
  }

  test('add and remove: layers and panes come and go, the others stay the same', () => {
    const { chart, list, labels, key } = live();
    expect(labels()).toEqual([[]]);
    for (const id of ['sma', 'rsi', 'ema', 'macd']) {
      list.add(id);
    }
    expect(labels()).toEqual([['SMA 20', 'EMA 20'], ['RSI 14'], ['MACD 12 26 9']]);
    const { layers } = chart.fake.host.panes[2]!;
    list.remove(key(1));
    list.remove(key(0));
    expect(labels()).toEqual([['EMA 20'], ['MACD 12 26 9']]);
    expect(chart.fake.host.panes[1]!.layers).toBe(layers);
  });

  test('a change is drawn in the next frame without new bars, by the same layer', () => {
    const { chart, list, key } = live();
    list.add('sma', { length: 1 });
    expect(lineOf(chart, bars).at(-1)).toBe(59);
    const [layer] = chart.fake.host.panes[0]!.layers;
    const redraws = chart.fake.redraws;
    list.change(key(0), { length: 3 });
    expect(chart.fake.redraws).toBeGreaterThan(redraws);
    expect(lineOf(chart, bars).at(-1)).toBe(58);
    expect(chart.fake.host.panes[0]!.layers[0]).toBe(layer);
    expect(layer!.history).toBe(2);
  });

  test('other inputs give an indicator that failed another chance, and its next failure is reported', () => {
    const { chart, list, key } = live();
    const picky = defineIndicator({ ...sma, id: 'picky', warmup: ({ length }) => (length > 5 ? NaN : 0) });
    (list as unknown as { available: Indicator[] }).available.push(picky);
    list.add('picky');
    const row = () => chart.frame({ bars })[0]!.layers[0]!.label;
    expect([row(), chart.errors.length]).toEqual(['SMA: error', 1]);
    // The others are left alone.
    list.add('ema');
    expect([row(), chart.errors.length]).toEqual(['SMA: error', 1]);
    list.change(key(0), { length: 6 });
    expect([row(), chart.errors.length]).toEqual(['SMA: error', 2]);
    list.change(key(0), { length: 5 });
    expect([row(), chart.errors.length]).toEqual(['SMA 5', 2]);
  });

  test.each(['warmup', 'calculate'] as const)(
    'onError may answer a failure of %s at once: with other inputs, or by removing it',
    (part) => {
      const picky = defineIndicator({
        ...sma,
        id: 'picky',
        [part]: (...args: [never, never, never]) => {
          const { length } = (part === 'warmup' ? args[0] : args[1]) as { length: number };
          if (length > 5) {
            throw new Error('too long');
          }
          return part === 'warmup' ? 0 : sma.calculate(...args);
        },
      } as unknown as Indicator);
      for (const answer of ['change', 'remove'] as const) {
        const { chart, list, labels, key } = live();
        (list as unknown as { available: Indicator[] }).available.push(picky);
        chart.fake.on.report = () => (answer === 'change' ? list.change(key(0), { length: 5 }) : list.remove(key(0)));
        list.add('picky');
        labels();
        expect(labels()).toEqual([answer === 'change' ? ['SMA 5'] : []]);
        expect(chart.errors).toEqual(['Module "live": Indicator "picky" failed: too long']);
      }
    },
  );

  test.each(['warmup', 'calculate'] as const)(
    '%s that changes the inputs itself: never the value of the old ones under the new label',
    (part) => {
      const { chart, list, labels, key } = live();
      let changes = 0;
      const change = () => {
        if (!changes++) {
          list.change(key(0), { length: 50 });
        }
      };
      const nervous = defineIndicator({
        ...sma,
        id: 'nervous',
        warmup: (inputs) => (part === 'warmup' && change(), sma.warmup(inputs, about())),
        calculate: (...args) => (part === 'calculate' && change(), sma.calculate(...args)),
      });
      (list as unknown as { available: Indicator[] }).available.push(nervous);
      list.add('nervous');
      const [main] = chart.frame({ bars });
      // The mean of 0 to 59 over the last 50 is 34.5, over the last 20 it would be 49.5.
      expect(main!.layers[0]).toMatchObject({ label: 'SMA 50', texts: ['$34.5'], history: 49 });
      expect(labels()).toEqual([['SMA 50']]);
      expect(chart.errors).toEqual([]);
    },
  );

  test('one that changes its inputs every time never gets a value, and that is no error', () => {
    const { chart, list, labels, key } = live();
    const restless = defineIndicator({
      ...sma,
      id: 'restless',
      calculate: (all, inputs, about) => (
        list.change(key(0), { length: inputs.length + 1 }),
        sma.calculate(all, inputs, about)
      ),
    });
    (list as unknown as { available: Indicator[] }).available.push(restless);
    list.add('restless');
    expect(chart.frame({ bars })[0]!.layers[0]).toMatchObject({ range: null, lines: [], texts: ['–'] });
    expect(labels()[0]![0]).toMatch(/^SMA \d+$/);
    expect(chart.errors).toEqual([]);
  });

  test('values of bars that were replaced meanwhile are not kept', () => {
    let calls = 0;
    const mine: Indicator = {
      ...sma,
      calculate(all) {
        if (!calls++) {
          chart.frame({ bars: barsOf([7, 7, 7]) });
        }
        return { value: all.map(({ close }) => close) };
      },
    };
    const chart = new IndicatorChart(indicators({ available: [mine], initial: [{ id: 'sma' }] }));
    expect(chart.frame({ bars })[0]!.layers[0]).toMatchObject({ range: null, texts: ['–'] });
    expect(chart.frame({ bars })[0]!.layers[0]!.texts).toEqual(['$59']);
  });

  test('a failure for inputs that are gone meanwhile does not hide the next one', () => {
    const { chart, list, labels, key } = live();
    const broken = defineIndicator({
      ...sma,
      id: 'broken',
      calculate(_, { length }) {
        if (length === 20) {
          list.change(key(0), { length: 5 });
        }
        throw new Error(`no ${length}`);
      },
    });
    (list as unknown as { available: Indicator[] }).available.push(broken);
    list.add('broken');
    expect(labels()).toEqual([['SMA: error']]);
    expect(chart.errors.map((error) => error.split(': ').at(-1))).toEqual(['no 20', 'no 5']);
  });

  test('an indicator is calculated once for the same bars and inputs', () => {
    let calls = 0;
    const counted = defineIndicator({ ...sma, calculate: (...args) => (calls++, sma.calculate(...args)) });
    const chart = new IndicatorChart(indicators({ available: [counted], initial: [{ id: 'sma' }] }));
    for (let i = 0; i < 5; i++) {
      chart.frame({ bars });
    }
    expect(calls).toBe(1);
    chart.frame({ bars, complete: false });
    chart.frame({ bars: [...bars, bar(1e9)] });
    expect(calls).toBe(3);
  });
});
