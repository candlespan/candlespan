import { createChart } from '@candlespan/core';
import { bollingerBands, ema, indicators, macd, rsi, stochastic, vwap } from '@candlespan/indicators';
import { indicatorSets } from '@candlespan/indicators/sets';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 11, start: 100, interval: '5m' });

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5m',
  datafeed,
  modules: [
    indicators({
      available: [ema, bollingerBands, vwap, rsi, macd, stochastic],
      initial: [{ id: 'macd' }],
      sets: indicatorSets({
        // The id of your user. What this trader saves stays in this browser, or on your server with `storage`.
        user: 'guest',
        // Yours, for every trader. An id or an input that is not in `available` above does not compile.
        available: [
          {
            id: 'trend',
            name: 'Trend',
            active: [
              { id: 'ema', inputs: { length: 12 } },
              { id: 'ema', inputs: { length: 26, color: '#e0a030' } },
              { id: 'rsi' },
            ],
          },
          {
            id: 'reversal',
            name: 'Reversal',
            active: [{ id: 'bollinger-bands' }, { id: 'stochastic', inputs: { length: 21 } }],
          },
          { id: 'session', name: 'Session', active: [{ id: 'vwap' }, { id: 'macd', hidden: true }] },
        ],
      }),
    }),
  ],
});

// Your code can do the same as the list: `use(set)` puts it on the chart, and `undo()` of the indicators takes it back.
chart.modules.indicators?.sets.watch(() => {
  console.log(
    'sets',
    chart.modules.indicators?.sets.now.available.map(({ name }) => name),
  );
});
