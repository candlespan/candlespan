import { describe, expect, test, vi } from 'vitest';
import { defineIndicator, rsi, sma, type About, type Indicator } from '../../../src/indicators.ts';
import { ValuesNow, type Data } from '../../../src/indicators/values-now.ts';
import type { Bar, SymbolInfo } from '../../../src/types.ts';
import { about, barsOf } from '../../helpers/indicator-chart.ts';

const symbol: SymbolInfo = {
  id: 'AAPL',
  name: 'Apple',
  tickSize: 0.01,
  timezone: 'America/New_York',
  intervals: ['1D'],
};
const data: Data = { bars: barsOf([1, 2, 3, 4, 5]), symbol, complete: false, interval: '1D', waited: 0 };
const inputs = { length: 2, color: '#000000', width: 1 };

/** The values of an indicator that does `look` with what it knows besides the bars. */
function looking(look: (about: About) => void) {
  const report = vi.fn<(cause: unknown) => void>();
  const calculate: typeof sma.calculate = (bars, inputs, about) => (look(about), sma.calculate(bars, inputs, about));
  const values = new ValuesNow(defineIndicator({ ...sma, calculate }), inputs, report);
  values.update(data);
  return { values, report };
}

test('the third argument has complete, symbol and interval', () => {
  const seen: About[] = [];
  looking((about) => void seen.push(about)).values.read();
  expect(seen).toEqual([{ complete: false, symbol, interval: '1D' }]);
});

test('writing into about.symbol is an error of the indicator, and the chart keeps its symbol', () => {
  const before = structuredClone(symbol);
  for (const write of [
    ({ symbol }: About) => void ((symbol as SymbolInfo).name = 'Other'),
    ({ symbol }: About) => void (symbol.intervals as string[]).push('1h'),
  ]) {
    const { values, report } = looking(write);
    expect([values.read(), values.failed]).toEqual([null, true]);
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(TypeError));
    expect(symbol).toEqual(before);
  }
});

test('RSI starts where history begins, and waits for its warmup elsewhere', () => {
  const bars = barsOf(Array.from({ length: 40 }, (_, i) => 100 + (i % 3)));
  const first = (complete: boolean) => {
    const values = new ValuesNow(rsi, inputs, () => {});
    values.update({ ...data, bars, complete });
    return values.read()!.value!.findIndex((value) => !Number.isNaN(value));
  };
  expect([first(true), first(false)]).toEqual([2, 24]);
});

describe('one that has no value for any bar', () => {
  const lost = (changes: Partial<Indicator> = {}) =>
    ({
      ...sma,
      warmup: () => 2,
      calculate: (bars: readonly Bar[]) => ({ value: bars.map(() => null) }),
      ...changes,
    }) as Indicator;
  const reports = (indicator: Indicator, ...frames: { count: number; complete?: boolean }[]) => {
    const report = vi.fn<(cause: unknown) => void>();
    const values = new ValuesNow(indicator, { length: 2, color: '#112233', width: 1 }, report);
    for (const { count, complete = true } of frames) {
      values.update({ bars: barsOf(Array<number>(count).fill(5)), ...about(complete), waited: 0 });
      values.read();
    }
    expect(values.failed).toBe(false);
    return report.mock.calls.map(([cause]) => String(cause));
  };
  const ERROR = 'RangeError: it gave no value for any of 30 bars';

  test('says so once, also with the next prices', () => {
    expect(reports(lost(), { count: 30 }, { count: 30 }, { count: 31 })).toEqual([ERROR]);
  });

  test('not while there are too few bars, or older ones are on their way', () => {
    expect(reports(lost(), { count: 2 }, { count: 15, complete: false }, { count: 30, complete: false })).toEqual([
      ERROR,
    ]);
  });

  test('not while another line of it has some. The chart loads older bars for the one that has none yet', () => {
    const plots = { value: sma.plots.value!, slow: sma.plots.value! };
    const calculate: Indicator['calculate'] = (bars) => ({
      value: bars.map(({ close }) => close),
      slow: bars.map(() => null),
    });
    const two = lost({ plots, calculate });
    expect(reports(two, { count: 30 })).toEqual([]);
    const values = new ValuesNow(two, inputs, () => {});
    const historyAt = (count: number) => {
      values.update({ ...data, bars: barsOf(Array<number>(count).fill(5)) });
      values.read();
      return values.history;
    };
    // Page by page, and ten times the warmup of 2 at most.
    expect([2, 3, 12, 50].map(historyAt)).toEqual([2, 3, 12, 20]);
  });

  test('not with one value somewhere, and not for marks, which can be rare', () => {
    expect(
      reports(lost({ calculate: (bars) => ({ value: bars.map((_, i) => (i === 5 ? 1 : NaN)) }) }), { count: 30 }),
    ).toEqual([]);
    expect(
      reports(lost({ plots: { value: { type: 'mark', color: 'color', place: 'above' } } }), { count: 30 }),
    ).toEqual([]);
  });
});

// Nobody reads a hidden one, and the chart lets old bars go by what it needed before.
test('how many bars it needs is unknown after a change of what that depends on, until it is calculated', () => {
  const report = vi.fn();
  const need = (change: (values: ValuesNow) => void) => {
    const values = new ValuesNow(sma as unknown as Indicator, inputs, report);
    values.update(data);
    values.read();
    const before = values.history;
    change(values);
    const after = [values.history, values.historyAt(0)];
    values.read();
    return [before, ...after, values.history];
  };
  expect(need((values) => values.setInputs({ ...inputs, length: 4 }))).toEqual([1, 0, 0, 3]);
  for (const change of [{ symbol: { ...symbol } }, { interval: '1h' as const }, { complete: true }]) {
    expect(need((values) => values.update({ ...data, ...change }))).toEqual([1, 0, 0, 1]);
  }
  // With each price it would hold all bars.
  expect(need((values) => values.update({ ...data, bars: barsOf([1, 2, 3, 4, 6]) }))).toEqual([1, 1, 1, 1]);
  expect(report).not.toHaveBeenCalled();
});
