// An indicator with bars of other symbols: which of them belong together, whose they are, and what the row says about them.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { correlation, defineIndicator, sma, type IndicatorsApi } from '../../../src/indicators.ts';
import type { OtherSymbol } from '../../../src/module-types.ts';
import { neededTimes } from '../../../src/other-symbols/needed-times.ts';
import { otherSymbols } from '../../../src/other-symbols.ts';
import type { Bar, Interval } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { about, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { flush } from '../../helpers/loader-setup.ts';
import { others } from '../../helpers/other-setup.ts';
import { feedOf } from '../../helpers/switching-setup.ts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const every = (step: number, closes: readonly number[], first = 0): Bar[] =>
  closes.map((close, i) => bar(first + i * step, close));
const minutes = (...closes: number[]) => every(MINUTE, closes);

type Name = 'X' | 'Y' | 'AAPL'; // the last one is the symbol of the chart

/** Correlations of 3 bars, each with a symbol of its own. */
function setup(...names: Name[]) {
  const available = [correlation(['X', 'Y', 'AAPL'])];
  const chart = new IndicatorChart(
    indicators({
      available,
      initial: names.map((symbol) => ({ id: 'correlation', inputs: { length: 3, symbol } }) as const),
    }),
  );
  const api = chart.fake.host.apis.indicators as unknown as IndicatorsApi;
  const { log } = chart.fake;
  return {
    chart,
    log,
    api,
    async frame(bars: readonly Bar[], interval: Interval = '1m', from = 0, to = bars.length - 1) {
      const layer = chart.frame({ bars, interval, from, to }).at(-1)!.layers[0]!;
      await vi.advanceTimersByTimeAsync(0);
      return layer;
    },
    /** What the last symbol that was loaded says from now on. */
    give(bars: readonly Bar[], changes: Partial<OtherSymbol> = {}) {
      const { owner, symbol } = chart.fake.loaded.at(-1)!;
      Object.assign(symbol, { bars, status: 'ready', live: true, missing: null, ...changes });
      chart.data.tellAgain(owner.layers());
    },
  };
}

describe('only bars that begin at the same time', () => {
  test('09:30 and 09:00 never do, and the row says why nothing is there', async () => {
    const { frame, give, chart } = setup('X');
    const bars = every(HOUR, [1, 2, 3], 9.5 * HOUR);
    await frame(bars, '1h');
    give(every(HOUR, [3, 2, 1], 9 * HOUR));
    const { lines, texts, row } = await frame(bars, '1h');
    expect([lines[0]!.values, texts, row!.note]).toEqual([
      [NaN, NaN, NaN],
      ['–'],
      { text: 'No bars at the same time', kind: 'quiet' },
    ]);
    // It is no failure of the indicator, so the page does not hear of one.
    expect(chart.errors).toEqual([]);
  });

  test('one of two days that is missing stays so when a later one comes', async () => {
    const { frame, give } = setup('X');
    const bars = every(2 * DAY, [1, 2, 3, 4]);
    await frame(bars, '2D');
    give(bars.filter((_, i) => i !== 2));
    expect((await frame(bars, '2D')).lines[0]!.values).toEqual([NaN, NaN, NaN, expect.closeTo(1, 12)]);
  });

  test('a week is the same one, whatever day it is stamped with', async () => {
    const { frame, give } = setup('X');
    const monday = Date.UTC(2026, 11, 7);
    await frame(every(7 * DAY, [1, 2, 3], monday), '1W');
    give(every(7 * DAY, [1, 2, 3], monday + 4 * DAY));
    expect((await frame(every(7 * DAY, [1, 2, 3], monday), '1W')).texts).toEqual(['1.00']);
    // A correction of the last week came as a second bar: the later one counts.
    give([...every(7 * DAY, [1, 2, 3], monday), bar(monday + 18 * DAY, 1)]);
    expect((await frame(every(7 * DAY, [1, 2, 3], monday), '1W')).texts).toEqual(['0.00']);
  });

  test('and so is a month', async () => {
    const { frame, give } = setup('X');
    const months = (day: number) => [1, 2, 3].map((close) => bar(Date.UTC(2026, close, day), close));
    await frame(months(1), '1M');
    give(months(4));
    expect((await frame(months(1), '1M')).texts).toEqual(['1.00']);
  });

  test('the other one has more bars, before the first one of the chart and between two of them', async () => {
    const { frame, give } = setup('X');
    const all = minutes(9, 8, 1, 2, 7, 3);
    const own = all.filter((_, i) => ![0, 1, 4].includes(i));
    await frame(own);
    give(all);
    expect((await frame(own)).lines[0]!.values).toEqual([NaN, NaN, expect.closeTo(1, 12)]);
  });
});

describe('whose bars they are', () => {
  test('the symbol of the chart itself is not loaded a second time, which could be a price behind', async () => {
    const { frame, log } = setup('AAPL');
    expect(await frame(minutes(1, 2, 3))).toMatchObject({
      label: 'Correlation 3 · Apple',
      texts: ['1.00'],
      row: { note: undefined },
    });
    expect((await frame(minutes(1, 2, -3))).texts).toEqual(['1.00']);
    expect(log).toEqual([]);
  });

  test('the chart goes to the symbol that is compared: that one is let go', async () => {
    const { frame, log, chart } = setup('X');
    await frame(minutes(1, 2, 3));
    chart.fake.state.set({ ...chart.fake.state.current, symbol: 'X' });
    expect((await frame(minutes(1, 2, 3))).texts).toEqual(['1.00']);
    expect(log).toEqual(['load X', 'remove X']);
  });

  /** AAPL with itself on a chart whose datafeeds say what they are asked for. */
  async function itself() {
    const bars = minutes(1, 2, 3);
    const [before, now] = [feedOf('AAPL', bars), feedOf('AAPL', minutes(3, 2, 1))];
    before.trades = now.trades = true;
    const { main, all } = others(before);
    const { chart, frame } = setup('AAPL');
    chart.fake.loadSymbol = (_, owner, name) => all.load(owner, name);
    chart.fake.datafeed = () => main.datafeed as typeof before;
    all.begin(true);
    expect((await frame(bars)).texts).toEqual(['1.00']);
    const draw = async () => {
      const symbol = { ...about().symbol, id: main.symbol };
      chart.frame({ bars: bars.slice(), symbol });
      await flush();
      return chart.frame({ bars: bars.slice(), symbol }).at(-1)!.layers[0]!;
    };
    const go = (changes: Partial<typeof main>) => {
      Object.assign(main, changes);
      all.wait();
      chart.fake.state.set({ ...chart.fake.state.current, symbol: main.symbol });
      all.begin(true);
      return draw();
    };
    return { before, now, go, draw };
  }

  test('the chart goes on from the symbol that is compared with itself: that one is loaded, and stays what the row says', async () => {
    const { before, go } = await itself();
    expect(await go({ symbol: 'MSFT' })).toMatchObject({
      label: 'Correlation 3 · AAPL',
      texts: ['1.00'],
      row: { note: undefined },
    });
    expect(before.calls).toContain('resolve AAPL');
  });

  test('and with it to another datafeed: no value until somebody asks for the new one, or the chart goes back', async () => {
    const { before, now, go } = await itself();
    const left = await go({ symbol: 'MSFT', datafeed: now });
    expect([left.texts, left.row!.note, now.calls]).toEqual([
      ['–'],
      { text: 'Not from the data source of the chart', kind: 'error' },
      [],
    ]);
    expect(await go({ symbol: 'IBM', datafeed: before })).toMatchObject({ texts: ['1.00'], row: { note: undefined } });
    const again = await itself();
    const { row } = await again.go({ symbol: 'MSFT', datafeed: again.now });
    row!.actions![0]!.run(null as never);
    await flush();
    expect(await again.draw()).toMatchObject({ texts: ['-1.00'], row: { note: undefined } });
  });

  test('symbol and datafeed of the chart change together: no value from the datafeed before, until somebody asks for the new one', async () => {
    const bars = minutes(1, 2, 3);
    const [before, now] = [feedOf('X', bars), feedOf('X', minutes(3, 2, 1))];
    before.trades = now.trades = true;
    const { main, all } = others(before);
    const { chart, frame } = setup('X');
    chart.fake.loadSymbol = (_, owner, name) => all.load(owner, name);
    all.begin(true);
    await frame(bars);
    await flush();
    expect((await frame(bars.slice())).texts).toEqual(['1.00']);
    Object.assign(main, { symbol: 'MSFT', datafeed: now });
    all.wait();
    chart.fake.state.set({ ...chart.fake.state.current, symbol: 'MSFT' });
    all.begin(true);
    await flush();
    const { texts, row } = await frame(bars.slice());
    expect([texts, row!.note]).toEqual([['–'], { text: 'Not from the data source of the chart', kind: 'error' }]);
    row!.actions![0]!.run(null as never);
    await flush();
    await frame(bars.slice());
    expect(await frame(bars.slice())).toMatchObject({ texts: ['-1.00'], row: { note: undefined } });
    all.destroy();
  });
});

describe('a value is over when no bar can change it any more', () => {
  const closed = (...closes: number[]) => minutes(...closes).map((each) => ({ ...each, closed: true }));

  test('the bar of the chart has closed, that of the other symbol has not', async () => {
    const { frame, give, api } = setup('X');
    await frame(closed(1, 2, 3));
    const read = async () => {
      await frame(closed(1, 2, 3));
      return api.valuesOf(api.active[0]!)!;
    };
    give(minutes(1, 2, 3));
    expect(await read()).toMatchObject({ closed: false, values: { value: expect.closeTo(1, 12) } });
    give(minutes(1, 2, -3));
    expect(await read()).toMatchObject({ closed: false, values: { value: expect.closeTo(-0.7559, 4) } });
    give(closed(1, 2, -3));
    expect(await read()).toMatchObject({ closed: true, values: { value: expect.closeTo(-0.7559, 4) } });
  });

  test('whoever watches hears of the end later, and once', async () => {
    const { frame, give, api } = setup('X');
    const heard: string[] = [];
    await frame(minutes(1, 2, 3));
    api.watchValues(
      api.active[0]!,
      ({ time, closed, values: { value } }) =>
        void heard.push(
          `${time / MINUTE} ${closed ? 'closed' : 'open'} ${typeof value === 'number' ? value.toFixed(2) : value}`,
        ),
    );
    const next = async (own: readonly number[], other: readonly number[]) => {
      give(minutes(...other));
      await frame(minutes(...own));
      return heard.splice(0);
    };
    expect(await next([1, 2, 3], [1, 2, 3])).toEqual(['2 open 1.00']);
    // The price of the chart is there first.
    expect(await next([1, 2, 3, 4], [1, 2, 3])).toEqual(['3 open null']);
    expect(await next([1, 2, 3, 4], [1, 2, -3])).toEqual(['2 open -0.76']);
    expect(await next([1, 2, 3, 4], [1, 2, 3, 4])).toEqual(['2 closed 1.00', '3 open 1.00']);
    // The other market has closed for a holiday, and says nothing more.
    expect(await next([1, 2, 3, 4, 5], [1, 2, 3, 4])).toEqual(['4 open null']);
    expect(await next([1, 2, 3, 4, 5, 6], [1, 2, 3, 4])).toEqual(['3 closed 1.00', '5 open null']);
    // Three bars at once, and the one that has waited is still told.
    expect(await next([1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6])).toEqual([
      '4 closed 1.00',
      '5 open 1.00',
      '6 open null',
    ]);
    expect(await next([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual([
      '5 closed 1.00',
      '6 closed 1.00',
      '7 closed 1.00',
      '8 closed 1.00',
      '9 open 1.00',
    ]);
  });

  test('a listener takes the chart to another symbol: no price of the one before comes after that', async () => {
    const { frame, give, api, chart } = setup('X');
    const heard: string[] = [];
    await frame(minutes(1, 2, 3));
    for (const name of ['a', 'b']) {
      api.watchValues(api.active[0]!, ({ closed }) => {
        heard.push(`${name} ${chart.fake.state.current.symbol}`);
        if (closed) {
          chart.fake.state.set({ ...chart.fake.state.current, symbol: 'MSFT' });
        }
      });
    }
    give(minutes(1, 2, 3));
    await frame(minutes(1, 2, 3));
    heard.length = 0;
    give(minutes(1, 2, 3, 4));
    await frame(minutes(1, 2, 3, 4));
    expect(heard).toEqual(['a AAPL']);
  });
});

test('a lost connection is said beside older prices that are on their way', async () => {
  const { frame, give } = setup('X');
  await frame(minutes(1, 2, 3, 4));
  give(minutes(1, 2, 3, 4).slice(1), { live: false, missing: 'loading' });
  const { texts, row } = await frame(minutes(1, 2, 3, 4));
  expect([texts, row!.note]).toEqual([['1.00'], { text: 'Loading · Not live', kind: 'error' }]);
});

test('with several symbols the row says which one it is about, and a press loads only that one again', async () => {
  const both = defineIndicator({
    ...sma,
    id: 'both',
    warmup: () => 0,
    calculate: (_bars, _, { barsOf }) => ({
      value: ['X', 'Y'].map((symbol) => barsOf!(otherSymbols, symbol))[0]!.map((each) => each?.close ?? NaN),
    }),
  });
  const chart = new IndicatorChart(indicators({ available: [both], initial: [{ id: 'both' }] }));
  const bars = minutes(1, 2, 3);
  const row = () => chart.frame({ bars })[0]!.layers[0]!.row!;
  row();
  await vi.advanceTimersByTimeAsync(0);
  const [x, y] = chart.fake.loaded;
  const [again, never] = [vi.fn(), vi.fn()];
  Object.assign(x!.symbol, {
    bars,
    status: 'ready',
    live: true,
    missing: null,
    info: { ...about().symbol, name: 'Ex' },
    reload: never,
  });
  chart.data.tellAgain(x!.owner.layers());
  expect(row()).toMatchObject({ note: { text: 'Y: Loading', kind: 'quiet' } });
  expect(row().actions?.map(({ icon }) => icon) ?? []).not.toContain('again');
  Object.assign(y!.symbol, { status: 'failed', message: 'No rights', reload: again });
  chart.data.tellAgain(y!.owner.layers());
  expect(row()).toMatchObject({ note: { text: 'Y: No rights', kind: 'error' } });
  row()
    .actions!.find(({ icon }) => icon === 'again')!
    .run(null as never);
  expect([again.mock.calls.length, never.mock.calls.length]).toEqual([1, 0]);
  Object.assign(x!.symbol, { live: false });
  chart.data.tellAgain(x!.owner.layers());
  expect(row().note!.text).toBe('Ex: Not live · Y: No rights');
});

test('the first visible value asks for as many bars together as it needs, over a holiday too', async () => {
  const { frame, give } = setup('X');
  const bars = minutes(1, 2, 3, 4, 5, 6, 7);
  await frame(bars);
  // Its bars begin at 2 and it has none at 3. The value at 4 needs those at 1, 2 and 4.
  give(bars.filter((_, i) => i !== 3).slice(2));
  const { history } = await frame(bars, '1m', 4, 6);
  const layout = { visible: { from: 4, to: 6 }, width: 30, view: { barWidth: 10, rightOffset: 0 } };
  expect(neededTimes(layout, bars, null, history)).toEqual({ view: MINUTE, ask: MINUTE });
});

test('a symbol with few bars together asks for ten times the warmup at most, also while the newest one is missing', async () => {
  const { frame, give } = setup('X');
  const bars = minutes(...Array.from({ length: 100 }, (_, i) => i));
  await frame(bars);
  give(bars.filter((_, i) => i % 12 === 0));
  expect((await frame(bars, '1m', 70, 99)).history).toBe(20);
});

test('an indicator that needs all bars there are', async () => {
  const all = defineIndicator({
    ...sma,
    id: 'all',
    warmup: () => Infinity,
    calculate: (bars, _, { barsOf }) => ({
      value: bars.map(({ close }, i) => close + (barsOf!(otherSymbols, 'X')[i]?.close ?? 0)),
    }),
  });
  const chart = new IndicatorChart(indicators({ available: [all], initial: [{ id: 'all' }] }));
  expect(chart.frame({ bars: minutes(1, 2, 3) })[0]!.layers.at(-1)!.history).toBe(Infinity);
});

describe('what stays loaded', () => {
  test('hidden, with another symbol: the one before is let go, and is not in the title', async () => {
    const { frame, api, log } = setup('X');
    await frame(minutes(1, 2, 3));
    api.change(api.active[0]!, { hidden: true, inputs: { symbol: 'Y' } });
    expect((await frame(minutes(1, 2, 3))).label).toBe('Correlation 3 · Y');
    expect(log).toEqual(['load X', 'load Y', 'remove X']);
  });

  test('hidden, and the chart goes to the symbol that is compared: that one is let go, and the title has the name of now', async () => {
    const { frame, give, api, log, chart } = setup('X');
    await frame(minutes(1, 2, 3));
    give(minutes(1, 2, 3), { info: { ...about().symbol, name: 'Old name' } });
    api.change(api.active[0]!, { hidden: true });
    expect((await frame(minutes(1, 2, 3))).label).toBe('Correlation 3 · Old name');
    chart.fake.state.set({ ...chart.fake.state.current, symbol: 'X' });
    expect((await frame(minutes(1, 2, 3))).label).toBe('Correlation 3 · Apple');
    expect(log).toEqual(['load X', 'remove X']);
  });

  test('one that fails after each question keeps the last good symbols and the last question', async () => {
    const own = defineIndicator({
      ...sma,
      id: 'own',
      warmup: () => 0,
      calculate(bars, _, { barsOf }) {
        const { close } = bars.at(-1)!;
        barsOf!(otherSymbols, `S${close}`);
        if (close > 1) {
          throw new Error('bad calculation');
        }
        return { value: bars.map((each) => each.close) };
      },
    });
    const chart = new IndicatorChart(indicators({ available: [own], initial: [{ id: 'own' }] }));
    for (const close of [1, 2, 3, 4]) {
      chart.frame({ bars: minutes(close) });
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(chart.fake.log).toEqual(['load S1', 'load S2', 'load S3', 'remove S2', 'load S4', 'remove S3']);
  });

  test('a price of one symbol calculates nothing for another one', async () => {
    const study = correlation(['X', 'Y']);
    const calculate = vi.fn(study.calculate);
    const available = [defineIndicator({ ...study, calculate })];
    const chart = new IndicatorChart(
      indicators({ available, initial: [{ id: 'correlation' }, { id: 'correlation', inputs: { symbol: 'Y' } }] }),
    );
    const bars = minutes(1, 2, 3);
    const draw = () => chart.frame({ bars });
    draw();
    await vi.advanceTimersByTimeAsync(0);
    const [x, y] = chart.fake.loaded;
    for (const { symbol } of [x!, y!]) {
      Object.assign(symbol, { bars, status: 'ready' });
    }
    chart.data.tellAgain(x!.owner.layers());
    draw();
    calculate.mockClear();
    Object.assign(x!.symbol, { bars: minutes(1, 2, 4) });
    chart.data.tellAgain(x!.owner.layers());
    draw();
    expect(calculate.mock.calls.map(([, { symbol }]) => symbol)).toEqual(['X']);
  });
});
