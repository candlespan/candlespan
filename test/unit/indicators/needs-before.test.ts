import { expect, test } from 'vitest';
import { obv, sma, type Available } from '../../../src/indicators.ts';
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
