import { defineChartType, type ChartTypeDefinition } from './define.ts';

/** Marks a text for the test that looks for missing translations. The chart translates it when it shows it. */
const text = (english: string) => english;

/** Those of the chart itself. */
export const candles: ChartTypeDefinition<'candles'> = /* @__PURE__ */ defineChartType({
  id: 'candles',
  name: text('Candles'),
  icon: 'M8 3v4M8 16v5M5 7h6v9H5zM17 3v6M17 17v4M14 9h6v8h-6z',
  layer: null,
});
