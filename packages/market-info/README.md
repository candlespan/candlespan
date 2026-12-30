# @candlespan/market-info

Whether the market of a Candlespan chart is open, its hours, and what else you know about it.

[Documentation](https://candlespan.com/docs/market-info/) · [API](https://candlespan.com/api/market-info/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/market-info
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { marketInfo, type MarketSource } from '@candlespan/market-info';

const source: MarketSource = {
  async info(symbol, signal) {
    const market = await (await fetch(`/my/markets/${encodeURIComponent(symbol)}`, { signal })).json();
    return {
      description: market.name,
      exchange: market.exchange,
      base: market.base,
      hours: market.hours,
      status: market.halted ? { state: 'halted', reason: market.reason } : null,
    };
  },
};

export const show = (container: HTMLElement, datafeed: Datafeed) =>
  createChart(container, { symbol: 'EURUSD', interval: '1h', datafeed, modules: [marketInfo({ source })] });
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

All options are in [Market info](https://candlespan.com/docs/market-info/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
