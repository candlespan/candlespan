# @candlespan/events

What a trader has bought and sold, dividends, earnings, splits, news and kinds of your
own, at the bars of a Candlespan chart.

[Documentation](https://candlespan.com/docs/events/) · [API](https://candlespan.com/api/events/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/events
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { events, type ChartEvent } from '@candlespan/events';

const symbolId = 'DEMO'; // the `id` that your datafeed gives

const source: ChartEvent[] = [
  {
    symbolId,
    id: 'a',
    kind: 'trade',
    side: 'buy',
    time: Date.parse('2026-03-16T14:05Z'),
    price: 102.5,
    quantity: { units: 3, unit: 'shares' },
  },
  { symbolId, id: 'b', kind: 'dividend', time: '2026-03-17', amount: 0.6, currency: 'USD' },
];

export const show = (container: HTMLElement, datafeed: Datafeed) =>
  createChart(container, { symbol: 'DEMO', interval: '1D', datafeed, modules: [events({ source })] });
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

All options are in [Trades and events](https://candlespan.com/docs/events/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
