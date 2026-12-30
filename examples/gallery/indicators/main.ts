import { createChart } from '@candlespan/core';
import { builtIn, indicators } from '@candlespan/indicators';
import { createMarket } from '../made-up-market.ts';
import { score } from './score.ts';
import { turns } from './turns.ts';

const { datafeed } = createMarket({ seed: 7, start: 100, interval: '5m' });

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5m',
  datafeed,
  modules: [
    indicators({
      // What a trader finds in the menu: all of ours, and two of your own. With a list of single ones only those are in your page.
      available: [...builtIn, turns, score],
      // What somebody sees who has never changed anything.
      initial: [
        { id: 'bollinger-bands' },
        { id: 'vwap' },
        { id: 'stochastic', inputs: { length: 21 } },
        { id: 'turns' },
      ],
      // Called after each change of the trader, for example to store it.
      onChange: (active) => console.log('on the chart now', active),
    }),
  ],
});

// Your code can do the same as the menu.
chart.modules.indicators?.add({ id: 'hma', inputs: { length: 50 } });
