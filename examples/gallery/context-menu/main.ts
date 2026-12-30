import { createChart } from '@candlespan/core';
import { compare } from '@candlespan/compare';
import { contextMenu, customMenuItem } from '@candlespan/context-menu';
import { drawings, horizontalLine, rectangle, trendLine } from '@candlespan/drawings';
import { ema, indicators, rsi, sma } from '@candlespan/indicators';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { priceScale } from '@candlespan/chart-types/scales';
import { datafeed, search } from '../made-up-exchange.ts';

const alerts: string[] = [];

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  modules: [
    // All items come from the modules in this list. Without one of them its items are not there.
    contextMenu(),
    // An item of your own, one module for each. It stands where you say, by default at a price.
    customMenuItem({
      name: 'alert',
      label: 'Add alert here',
      icon: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4',
      onPress({ state }, { price }) {
        alerts.push(`${state.symbol} at ${price}`);
        document.querySelector('#alerts')!.textContent = `Alerts: ${alerts.join(', ')}`;
      },
    }),
    compare({ search }),
    indicators({ available: [sma, ema, rsi], initial: [{ id: 'ema' }, { id: 'rsi' }] }),
    drawings({ available: [trendLine, horizontalLine, rectangle] }),
    priceScale(),
    chartSettings(),
  ],
});

// It has its API under its name.
chart.modules.alert?.update({ label: 'Add alert at this price' });
