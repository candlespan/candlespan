import { createChart } from '@candlespan/core';
import { alerts } from '@candlespan/alerts';
import { contextMenu } from '@candlespan/context-menu';
import { localAlerts } from '@candlespan/core/storage';
import { more } from '@candlespan/toolbar/more';
import { navigation } from '@candlespan/toolbar/navigation';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 7, start: 100 });

createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [
    // The alerts stay in this browser, and this page watches the prices. With a server of yours, give your own source.
    alerts({ source: localAlerts({ user: 'demo', feed: 'made-up' }), plus: true }),
    contextMenu(),
    navigation(),
    more(),
  ],
});
