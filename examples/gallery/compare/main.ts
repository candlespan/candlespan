import { createChart } from '@candlespan/core';
import { compare } from '@candlespan/compare';
import { correlation, indicators } from '@candlespan/indicators';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { priceScale } from '@candlespan/chart-types/scales';
import { symbolSearch } from '@candlespan/toolbar/symbol-search';
import { datafeed, search } from './markets.ts';

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '1D',
  datafeed,
  modules: [
    symbolSearch({ search }),
    intervalMenu({ place: 'top', favorites: ['5m', '1h', '1D'] }),
    compare({
      // The same search as for the symbol of the chart. Without it there is no "Compare" button.
      search,
      // What somebody sees who has never changed anything.
      initial: [{ symbol: 'BIG500' }, { symbol: 'COIN' }],
      // Each symbol loads a history and has a subscription of its own.
      max: 4,
      // Called after each change of the trader, for example to store it.
      onChange: (symbols) => console.log('compared now', symbols),
    }),
    // How alike two symbols move, from 1 to -1. A trader picks one of these in its settings.
    indicators({ available: [correlation(['BIG500', 'ZETA', 'COIN'])], initial: [{ id: 'correlation' }] }),
    // Percent since the first visible bar or since a day, or an index that begins at 100.
    priceScale(),
  ],
});

// Your code can do the same as the field: add('ZETA', { pane: 'own' }), or remove one of `active`.
console.log('compared at the start', chart.modules.compare?.active);
