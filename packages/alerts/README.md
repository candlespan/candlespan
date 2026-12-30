# @candlespan/alerts

The price alerts of a trader as lines on a Candlespan chart. Your server watches the prices.

[Documentation](https://candlespan.com/docs/alerts/) · [API](https://candlespan.com/api/alerts/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/alerts
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { alerts, type AlertList, type AlertSource } from '@candlespan/alerts';

const source: AlertSource = {
  getAlerts: async (signal) => ({
    alerts: (await (await fetch('/my/alerts', { signal })).json()) as AlertList['alerts'],
  }),
};

export const show = (container: HTMLElement, datafeed: Datafeed) =>
  createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [alerts({ source })] });
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

All options are in [Price alerts](https://candlespan.com/docs/alerts/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
