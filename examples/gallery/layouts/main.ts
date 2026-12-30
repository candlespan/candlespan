import { createChart } from '@candlespan/core';
import { candles, chartType, heikinAshi, line } from '@candlespan/chart-types';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { layouts, layoutStore } from '@candlespan/layouts';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { more } from '@candlespan/toolbar/more';
import { localLayouts } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 5, start: 80 });

// Your id of the trader. One store is enough for all charts of a page.
const store = layoutStore({ here: localLayouts('demo-user') });

createChart(document.querySelector<HTMLElement>('#chart')!, {
  // Where the trader was the last time, or your start.
  ...(store.last('main') ?? { symbol: 'ACME', interval: '5s' }),
  datafeed,
  modules: [
    chartType({ available: [candles, line, heikinAshi] }),
    indicators({ available: [sma, ema, rsi, macd] }),
    volume(),
    chartSettings(),
    // It keeps what the trader sets, so the chart needs no `saved` and no `onSave`. The name of the chart never changes.
    layouts({ store, chart: 'main' }),
    more(),
  ],
});

// Your code sees what the trader does, and can do the same: open, create, rename and remove.
store.watch(() => console.log('layouts', store.state.layouts));
