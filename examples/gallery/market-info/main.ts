import { createChart } from '@candlespan/core';
import { candles, chartType, line } from '@candlespan/chart-types';
import { customButton } from '@candlespan/core/custom-button';
import { indicators, rsi, sma } from '@candlespan/indicators';
import { marketInfo } from '@candlespan/market-info';
import { more } from '@candlespan/toolbar/more';
import { navigation } from '@candlespan/toolbar/navigation';
import { priceScale } from '@candlespan/chart-types/scales';
import { createMarket } from '../made-up-market.ts';
import { Markets } from './markets.ts';

const { datafeed } = createMarket({ seed: 11, start: 60 });
const markets = new Markets();
let isHalted = false;

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [
    marketInfo({
      source: markets,
      // Always seen at the end of the panel, for a text that has to be there.
      pinned: 'You can lose more than you pay in.',
    }),
    customButton({
      name: 'halt',
      label: 'Halt trading',
      pressed: isHalted,
      onPress: () => halt(!isHalted),
    }),
    chartType({ available: [candles, line] }),
    indicators({ available: [sma, rsi] }),
    priceScale(),
    navigation(),
    // On a phone the buttons that do not fit, the last ones first, go into a list "More".
    more(),
  ],
});

/** A trader learns of it at once, also while the panel is shut. */
function halt(next: boolean) {
  isHalted = next;
  markets.halt(isHalted);
  chart.modules.halt?.update({ pressed: isHalted });
}

// The panel opens with "Info" above the chart, or from your code.
chart.modules.marketInfo?.open();
