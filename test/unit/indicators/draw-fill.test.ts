import { expect, test } from 'vitest';
import * as entry from '../../../src/indicators.ts';
import { defineIndicator, type Indicator } from '../../../src/indicators.ts';
import type { PlotFill } from '../../../src/indicators/define.ts';
import { barsOf, IndicatorChart, indicators } from '../../helpers/indicator-chart.ts';

const color = (value: string) => ({ type: 'color', label: 'Color', default: value }) as const;

/** Between the close and a line at 10. In the pane of the test a value is its own height. */
function fillsOf(closes: number[], fill: Partial<PlotFill>, shown: { from?: number; to?: number } = {}) {
  const study = defineIndicator({
    id: 'cloud',
    name: 'Cloud',
    inputs: {
      up: color('#00ff00'),
      down: color('#ff0000'),
      opacity: { type: 'integer', label: 'Opacity', default: 40 },
    },
    warmup: () => 0,
    pane: 'main',
    plots: { close: { type: 'line', color: 'up' }, ten: { type: 'line', color: 'down' } },
    fills: [{ between: ['close', 'ten'], color: 'up', ...fill }] as readonly PlotFill<'up' | 'down' | 'opacity'>[],
    calculate: (bars) => ({ close: bars.map(({ close }) => close), ten: bars.map(() => 10) }),
  });
  const chart = new IndicatorChart(indicators({ available: [study as Indicator], initial: [{ id: 'cloud' }] }));
  const [lines, below] = chart.frame({ bars: barsOf(closes), ...shown })[0]!.layers;
  expect(chart.errors).toEqual([]);
  expect(lines!.fills).toEqual([]);
  return { label: lines!.label, fills: below!.fills };
}

test('one color: the area between the two lines, one bar over both ends of what is visible', () => {
  const { fills, label } = fillsOf([11, 12, 9, 13, 14], {}, { from: 2, to: 2 });
  expect(fills).toEqual([{ one: [1, 12, 2, 9, 3, 13], other: [1, 10, 2, 10, 3, 10], color: '#00ff00', opacity: 0.1 }]);
  // The opacity is no input that belongs into the name, once it is one of a fill.
  expect([label, fillsOf([11], { opacity: 'opacity' }).label]).toEqual(['Cloud 40', 'Cloud']);
});

test('hidden, its area goes with its lines', () => {
  const { bollingerBands } = entry;
  const chart = new IndicatorChart(
    indicators({ available: [bollingerBands], initial: [{ id: 'bollinger-bands', inputs: { length: 2 } }] }),
  );
  const fills = () => chart.frame({ bars: barsOf([1, 5, 2, 8]) })[0]!.layers.flatMap((layer) => layer.fills);
  expect(fills()).toHaveLength(1);
  const api = chart.fake.host.apis.indicators as entry.IndicatorsApi;
  api.change(api.active[0]!, { hidden: true });
  expect(fills()).toEqual([]);
});

test('two colors change where the lines cross, between the bars', () => {
  const [over, under] = fillsOf([12, 6, 11], { below: 'down', opacity: 'opacity' }).fills;
  const crossings = { first: 1 / 3, second: 1.8 };
  const x = [0, crossings.first, 1, crossings.second, 2];
  const line = (heights: number[]) =>
    heights.flatMap((height, i) => [expect.closeTo(x[i]!, 9), expect.closeTo(height, 9)]);
  expect(over).toEqual({
    one: line([12, 10, 10, 10, 11]),
    other: line([10, 10, 10, 10, 10]),
    color: '#00ff00',
    opacity: 0.4,
  });
  expect(under).toEqual({
    one: line([10, 10, 6, 10, 10]),
    other: line([10, 10, 10, 10, 10]),
    color: '#ff0000',
    opacity: 0.4,
  });
});

test('a gap in a line is one in the area, and makes no crossing', () => {
  const [over, under] = fillsOf([12, NaN, 6], { below: 'down' }).fills;
  expect(over!.one).toEqual([0, 12, 1, NaN, 2, 10]);
  expect(under!.one).toEqual([0, 10, 1, 10, 2, 6]);
  expect(under!.other).toEqual([0, 10, 1, 10, 2, 10]);
});
