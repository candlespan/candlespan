import { createChart } from '@candlespan/core';
import { volume } from '@candlespan/indicators/volume';
import { createMarket } from '../made-up-market.ts';

// Your own datafeed goes here: symbols, history and live prices. This one makes them up.
const { datafeed } = createMarket({ seed: 7, start: 100 });

createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [volume()],
});
