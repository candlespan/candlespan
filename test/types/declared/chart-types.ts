import {
  area,
  bars,
  candles,
  chartType,
  defineChartType,
  heikinAshi,
  hollowCandles,
  line,
} from '../../../src/chart-types.ts';

export const dots = defineChartType({ id: 'acme/dots', name: 'Dots', layer: () => ({ draw() {} }) });
export const types = chartType({ available: [candles, bars, line, area, hollowCandles, heikinAshi, dots] });
