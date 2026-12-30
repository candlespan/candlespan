import { describe, expect, test, vi } from 'vitest';
import { correlation, defineIndicator, sma, type About } from '../../../src/indicators.ts';
import type { OtherSymbol } from '../../../src/module-types.ts';
import { otherSymbols } from '../../../src/other-symbols.ts';
import type { Bar } from '../../../src/types.ts';
import { bar } from '../../helpers/bars.ts';
import { gaps } from '../../helpers/indicator-cases.ts';
import { about, barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';
import { expectClose, valuesOf } from '../../helpers/indicator-values.ts';

const own = [44.3, 44.1, 44.9, 45.6, 45.2, 46, 45.1, 44.7];
const spx = [101, 100.2, 103.5, 104.1, 104.9, 106, 102.2, 103];
const WHOLE = [0.923212257543, 0.934459342952, 0.737925620488, 0.767752322332];
const WITH_GAP = [0.971267566254, 0.914635679485, 0.800391842953];
const spxOnly = correlation(['SPX']);

describe('its values', () => {
  const values = (closes: readonly number[], other: readonly (number | null)[], length: number) => {
    const others = other.map((close, i) => (close === null ? null : bar(i * 60_000, close)));
    return valuesOf(spxOnly, barsOf(closes), { length }, { ...about(), barsOf: () => others });
  };

  // By the sums of the products, as exact fractions in another language.
  test('five bars of two prices', () => {
    expectClose(values(own, spx, 5), { value: [...gaps(4), ...WHOLE] });
  });

  test('a bar that the other one lacks has no value, and those behind it count one bar more', () => {
    expectClose(
      values(
        own,
        spx.map((close, i) => (i === 3 ? null : close)),
        5,
      ),
      { value: [...gaps(5), ...WITH_GAP] },
    );
  });

  // Deviations -2 -1 0 1 2 and -1 -2 1 0 2: 8 of 10.
  test('by hand, and both ends', () => {
    expectClose(values([1, 2, 3, 4, 5], [2, 1, 4, 3, 5], 5), { value: [...gaps(4), 0.8] });
    expectClose(values([1, 2, 4], [10, 20, 40], 3), { value: [...gaps(2), 1] });
    expectClose(values([1, 2, 4], [-1, -2, -4], 3), { value: [...gaps(2), -1] });
  });

  test('none while one of the two stands still, also at a price that no computer can write', () => {
    expectClose(values([0.1, 0.1, 0.1], [1, 2, 3], 3), { value: gaps(3) });
    expectClose(values([1, 2, 3], [1.1, 1.1, 1.1], 3), { value: gaps(3) });
  });

  test.each([1e90, 1e-90])('prices of any size: %s', (size) => {
    expectClose(
      values(
        [1, 2, 3, 4, 5].map((close) => close * size),
        [2, 1, 4, 3, 5].map((close) => close * size),
        5,
      ),
      { value: [...gaps(4), 0.8] },
    );
  });

  test('with the same inputs only what is new is worked out, and it is the same as all of it', () => {
    const inputs = { length: 5 };
    const all = {
      ...Object.fromEntries(Object.entries(spxOnly.inputs).map(([name, { default: value }]) => [name, value])),
      ...inputs,
    } as never;
    const run = (closes: readonly number[], other: readonly (number | null)[], kept = all) =>
      spxOnly.calculate(barsOf(closes), kept, {
        ...about(),
        barsOf: () => other.map((close, i) => (close === null ? null : bar(i * 60_000, close))),
      }).value;
    const [missing, higher] = [
      spx.map((close, i) => (i === 3 ? null : close)),
      spx.map((close, i) => (i === 2 ? 90 : close)),
    ];
    // A longer one, a new price, one that is corrected, one that is missing, fewer bars, and older ones in front.
    for (const [closes, other] of [
      [own.slice(0, 7), spx.slice(0, 7)],
      [own, spx],
      [[...own.slice(0, 7), 50], spx],
      [own, higher],
      [own, missing],
      [own.slice(2), spx.slice(2)],
      [own, spx],
    ] as const) {
      expect(run(closes, other)).toEqual(run(closes, other, { ...(all as object) } as never));
    }
    expect(run(own, spx)).toEqual([...gaps(4), ...WHOLE.map((value) => expect.closeTo(value, 11))]);
    // Code of a page can use one object again.
    inputs.length = 6;
    Object.assign(all, inputs);
    expect(run(own, spx)).toEqual(run(own, spx, { ...(all as object) } as never));
  });

  test('without other bars there is none', () => {
    expectClose(valuesOf(spxOnly, barsOf(own), { length: 2 }), { value: gaps(8) });
  });
});

test('it takes only the symbols of the page, and the first one is the default', () => {
  const two = correlation(['SPX', 'NDX']);
  expect(two.inputs.symbol).toMatchObject({ options: ['SPX', 'NDX'], default: 'SPX' });
  // @ts-expect-error: an empty list has no default
  expect(() => correlation([])).toThrow('has no options for the input "symbol"');
});

describe('on a chart', () => {
  const DAY = 86_400_000;
  const days = (closes: readonly number[], from = 0): Bar[] => closes.map((close, i) => bar((from + i) * DAY, close));
  const setup = (available = [correlation(['SPX', 'NDX'])], id: 'correlation' = 'correlation') => {
    const module = indicators({ available, initial: [{ id, inputs: { length: 5 } }] });
    const chart = new IndicatorChart(module);
    const { loaded, log } = chart.fake;
    return {
      chart,
      log,
      module,
      api: chart.fake.host.apis.indicators as unknown as {
        active: object[];
        change(item: object, changes: object): void;
        remove(item: object): void;
      },
      async frame(bars = days(own), timezone = 'UTC') {
        const { layers } = chart
          .frame({ bars, symbol: { id: 'ACME', name: 'Acme', tickSize: 0.01, timezone, intervals: [] } })
          .at(-1)!;
        await Promise.resolve();
        return layers[0]!;
      },
      /** What another symbol says from now on. */
      other(changes: Partial<OtherSymbol>, at = -1) {
        Object.assign(loaded.at(at)!.symbol, { status: 'ready', live: true, missing: null, ...changes });
        chart.data.tellAgain(loaded.at(at)!.owner.layers());
      },
    };
  };

  test('it loads its symbol after the frame, says so, and has values with its bars', async () => {
    const { frame, log, other, chart } = setup();
    expect(await frame()).toMatchObject({
      label: 'Correlation 5 · SPX',
      texts: ['–'],
      row: { always: true, note: { text: 'Loading', kind: 'quiet' } },
    });
    expect(log).toEqual(['load SPX']);
    other({ bars: days(spx) });
    const { texts, row, lines } = await frame();
    expect([texts, row!.note]).toEqual([[WHOLE.at(-1)!.toFixed(2)], undefined]);
    expect(lines[0]!.values.at(-1)).toBeCloseTo(WHOLE.at(-1)!, 12);
    expect([log, chart.errors]).toEqual([['load SPX'], []]);
  });

  test('a new price of the other symbol counts at once', async () => {
    const { frame, other } = setup();
    await frame();
    other({ bars: days(spx) });
    const before = (await frame()).lines[0]!.values.at(-1);
    other({ bars: days([...spx.slice(0, -1), 90]) });
    expect((await frame()).lines[0]!.values.at(-1)).not.toBe(before);
  });

  test('bars belong together by their time, and an open one does not take an old price', async () => {
    const { frame, other } = setup();
    await frame();
    // It has begun a day later, and its newest bar is still missing.
    other({ bars: days(spx.slice(1, -1), 1) });
    const { lines, texts } = await frame();
    const values = lines[0]!.values;
    expect(values.slice(5, 7).map((value) => Number(value.toFixed(9)))).toEqual(
      WHOLE.slice(1, 3).map((value) => Number(value.toFixed(9))),
    );
    expect([values[4], values[7], texts]).toEqual([NaN, NaN, ['–']]);
  });

  test.each(['America/New_York', 'Pacific/Kiritimati'])('also days of an exchange in %s', async (timezone) => {
    const { frame, other, chart } = setup();
    await frame(days(own), timezone);
    other({ bars: days(spx) });
    expect([(await frame(days(own), timezone)).texts, chart.errors]).toEqual([[WHOLE.at(-1)!.toFixed(2)], []]);
  });

  test('another symbol: the one before is let go, and its values are gone', async () => {
    const { frame, other, api, log } = setup();
    await frame();
    other({ bars: days(spx) });
    await frame();
    api.change(api.active[0]!, { inputs: { symbol: 'NDX' } });
    expect(await frame()).toMatchObject({ label: 'Correlation 5 · NDX', texts: ['–'] });
    expect(log).toEqual(['load SPX', 'load NDX', 'remove SPX']);
    api.remove(api.active[0]!);
    expect(log.at(-1)).toBe('remove NDX');
  });

  test('one that cannot be loaded says why, and a button tries again', async () => {
    const { frame, other, chart } = setup();
    await frame();
    const reload = vi.fn();
    other({ status: 'failed', message: 'Unknown symbol', reload });
    const { row } = await frame();
    expect(row).toMatchObject({
      always: true,
      note: { text: 'Unknown symbol', kind: 'error' },
      actions: [{ icon: 'again', label: 'Try again: Correlation 5 · SPX' }],
    });
    row!.actions![0]!.run(null as never);
    expect(reload).toHaveBeenCalledOnce();
    expect(chart.errors).toEqual([]);
  });

  test('prices that are not live are named', async () => {
    const { frame, other } = setup();
    await frame();
    other({ bars: days(spx), live: false });
    expect((await frame()).row).toMatchObject({ note: { text: 'Not live', kind: 'error' } });
  });

  test('one that asks for no other symbol is not calculated again for their prices', async () => {
    const calculate = vi.fn(sma.calculate);
    const chart = new IndicatorChart(
      indicators({
        available: [spxOnly, defineIndicator({ ...sma, calculate })],
        initial: [{ id: 'sma' }, { id: 'correlation' }],
      }),
    );
    const bars = days(own);
    chart.frame({ bars });
    await Promise.resolve();
    const { owner } = chart.fake.loaded[0]!;
    chart.data.tellAgain(owner.layers());
    chart.frame({ bars });
    expect(calculate).toHaveBeenCalledOnce();
  });
});

describe('an indicator of a page', () => {
  const run = async (look: (about: About) => void) => {
    const own = defineIndicator({
      ...sma,
      id: 'own',
      calculate: (bars, inputs, about) => (look(about), sma.calculate(bars, inputs, about)),
    });
    const chart = new IndicatorChart(indicators({ available: [own], initial: [{ id: 'own' }] }));
    const bars = barsOf([1, 2, 3]);
    const { label } = chart.frame({ bars })[0]!.layers[0]!;
    await Promise.resolve();
    return {
      label,
      log: chart.fake.log,
      errors: chart.fake.errors.map(({ cause }) => String((cause as Error).cause ?? cause)),
    };
  };

  test('can ask for several', async () => {
    const { label, log } = await run(({ barsOf }) =>
      ['A', 'B'].forEach((symbol) => expect(barsOf!(otherSymbols, symbol)).toEqual([null, null, null])),
    );
    expect([label, log]).toEqual(['SMA 20 · A · B', ['load A', 'load B']]);
  });

  test('hears what is wrong with its call', async () => {
    expect(String((await run(({ barsOf }) => barsOf!(undefined as never, 'A'))).errors)).toContain(
      'barsOf needs `otherSymbols`',
    );
    expect(String((await run(({ barsOf }) => barsOf!(otherSymbols, ''))).errors)).toContain('barsOf needs a symbol');
  });
});
