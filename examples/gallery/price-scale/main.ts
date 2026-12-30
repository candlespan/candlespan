import { createChart } from '@candlespan/core';
import { priceScale } from '@candlespan/chart-types/scales';
import { symbolSearch } from '@candlespan/toolbar/symbol-search';
import { datafeed, search } from './history.ts';

const container = document.querySelector<HTMLElement>('#chart')!;
const chart = createChart(container, {
  symbol: 'ACME',
  interval: '1W',
  datafeed,
  // So narrow that all ten years are in view, with some room for the axis.
  view: { barWidth: (container.clientWidth - 90) / 540 },
  modules: [
    symbolSearch({ search }),
    priceScale({
      // What somebody sees who has never chosen a scale. `labels: 'percent'` and `since: '2026-01-01'` belong here too.
      initial: { scale: 'logarithmic' },
      // The choice of the trader. It stays the same while a price below zero makes the axis linear.
      onChange: (choice) => console.log('chosen', choice),
    }),
  ],
  // What the axis really is at the moment.
  onChange: ({ scale, priceLabels }) => console.log('on the axis', scale, priceLabels),
});

// Your code can do the same as the menu: set({ labels: 'percent' }).
console.log('chosen at the start', chart.modules.priceScale?.now);
