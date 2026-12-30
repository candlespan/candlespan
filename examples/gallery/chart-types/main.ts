import { createChart } from '@candlespan/core';
import { area, bars, baseline, candles, chartType, heikinAshi, hollowCandles, line } from '@candlespan/chart-types';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 7, start: 100 });

createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [
    // The first one is shown until the trader picks another one. The baseline asks for a price, for example the entry.
    chartType({ available: [area, candles, hollowCandles, bars, line, baseline, heikinAshi] }),
  ],
});
