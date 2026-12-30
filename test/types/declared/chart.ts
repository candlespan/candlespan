// A package that emits declarations needs a name for every type in them. Most files in here import one entry point only,
// because another one could have the name. That it is missing shows only in the built package: see test/package.ts.
import { createChart, type Datafeed } from '../../../src/index.ts';
import { indicators, rsi, sma } from '../../../src/indicators.ts';
import { symbolSearch, type SymbolSearch } from '../../../src/symbol-search.ts';
import { volume } from '../../../src/volume.ts';

export const show = (box: HTMLElement, datafeed: Datafeed, search: SymbolSearch) =>
  createChart(box, {
    symbol: 'AAPL',
    interval: '1D',
    datafeed,
    modules: [volume(), indicators({ available: [sma, rsi] }), symbolSearch({ search })],
  });
