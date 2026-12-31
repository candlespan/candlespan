import { expect, test } from 'vitest';
import { obv, sma, type About, type Available, type IndicatorsApi } from '../../../src/indicators.ts';
import { otherSymbols } from '../../../src/other-symbols.ts';
import { generateBars } from '../../helpers/bars.ts';
import { IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

test('a sum from the first bar on keeps all bars, a value with a warmup does not', () => {
  const chart = new IndicatorChart(
    indicators<Available>({ available: [sma, obv], initial: [{ id: 'sma' }, { id: 'obv' }] }),
  );
  chart.frame({ bars: generateBars(50) });
  expect(chart.fake.host.panes.map(({ layers }) => layers.map((layer) => layer.needsBefore!(0)))).toEqual([
    [false],
    [true],
  ]);
});

test('the same while they are hidden: from the start, with other inputs and on another interval', () => {
  const broken = { ...sma, id: 'broken', warmup: () => NaN };
  const chart = new IndicatorChart(
    indicators<Available>({
      available: [sma, obv, broken],
      // Nobody knows what one needs whose warmup fails.
      initial: [{ id: 'sma' }, { id: 'obv' }, { id: 'broken' }],
    }),
  );
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  for (const item of api.active) {
    api.change(item, { hidden: true });
  }
  const needs = () => chart.fake.host.panes.flatMap(({ layers }) => layers.map((layer) => layer.needsBefore!(0)));
  chart.frame({ bars: generateBars(50) });
  expect(needs()).toEqual([false, true, true]);
  api.change(api.active[0]!, { inputs: { length: 5 } });
  expect(needs()).toEqual([false, true, true]);
  chart.frame({ bars: generateBars(50), interval: '1h' });
  expect(needs()).toEqual([false, true, true]);
  expect(chart.errors).toEqual([]);
});

test('a warmup that asks for another symbol: all bars stay until its values were wanted once', () => {
  const sum = { ...sma, id: 'sum', warmup: (_: unknown, { barsOf }: About) => (barsOf ? 0 : 1) };
  const other = {
    ...sma,
    id: 'other',
    warmup: (_: unknown, { barsOf }: About) => (barsOf!(otherSymbols, 'MSFT'), 5),
  };
  const chart = new IndicatorChart(
    indicators<Available>({ available: [sum, other], initial: [{ id: 'sum' }, { id: 'other' }] }),
  );
  const api = chart.fake.host.apis.indicators as IndicatorsApi;
  const needs = () => chart.fake.host.panes.flatMap(({ layers }) => layers.map((layer) => layer.needsBefore!(0)));
  chart.frame({ bars: generateBars(50) });
  expect(needs()).toEqual([true, false]);
  for (const item of api.active) {
    api.change(item, { hidden: true });
  }
  chart.frame({ bars: generateBars(50), interval: '1h' });
  expect(needs()).toEqual([true, true]);
  expect(chart.errors).toEqual([]);
});
