import { expect, test } from 'vitest';
import { defineIndicator } from '../../../src/indicators/define.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

test('a plot that does not scale is drawn, and the axis is as without it', () => {
  const far = defineIndicator({
    id: 'far',
    name: 'Far',
    warmup: () => 0,
    pane: 'own',
    inputs: { color: { type: 'color', label: 'Color', default: '#123456' } },
    plots: { near: { type: 'line', color: 'color' }, far: { type: 'points', color: 'color', scales: false } },
    calculate: (bars) => ({ near: bars.map(({ close }) => close), far: bars.map(({ close }) => close * 100) }),
  });
  const [, own] = new IndicatorChart(indicators({ available: [far], initial: [{ id: 'far' }] })).frame({
    bars: barsOf([8, 7]),
  });
  expect(own!.layers[0]!.range).toEqual({ min: 7, max: 8 });
  expect(own!.layers[0]!.row!.values).toHaveLength(2);
});
