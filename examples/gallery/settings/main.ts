import { createChart } from '@candlespan/core';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { more } from '@candlespan/toolbar/more';
import { localSaved } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';
import { createMarket } from '../made-up-market.ts';
import { roundLevels } from './levels.ts';

const { datafeed } = createMarket({ seed: 5, start: 80 });

// Your id of the trader, and a name for this chart. What the trader sets is kept in this browser.
const mine = localSaved('demo-user', 'settings-example');

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [
    volume({ color: 'direction' }),
    // Has a part of its own in the form, because it says what can be set.
    roundLevels(),
    chartSettings(),
    more(),
  ],
  saved: mine.saved,
  onSave: mine.save,
  // What traders cannot change here. The form does not have it.
  fixed: ['volume.opacity'],
});

// The form opens with "Settings" above the chart, or from your code.
chart.modules.chartSettings?.open();

// In a WebView: call this for the Back key of the phone, and leave the page only if it returns false.
Object.assign(window, { onBackKey: () => chart.closeTop() });
