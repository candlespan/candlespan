import type { ChartModule } from '../../../src/index.ts';
import { otherSymbols, pricesAt, type OtherSymbol } from '../../../src/other-symbols.ts';

export const index: ChartModule = {
  name: 'index',
  attach(chart) {
    const spx: OtherSymbol = chart.loadSymbol(otherSymbols, 'SPX', chart.datafeed());
    pricesAt([], spx.bars, { interval: '1D', timezone: 'UTC' });
  },
};
