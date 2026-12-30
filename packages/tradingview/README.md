# @candlespan/tradingview

Uses a datafeed that you have written for the TradingView charting library in the charts of
Candlespan.

[Documentation](https://candlespan.com/docs/feed-adapter/) · [API](https://candlespan.com/api/tradingview/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/tradingview
```

```ts
import { createChart } from '@candlespan/core';
import { fromTradingViewDatafeed, type ForeignDatafeed } from '@candlespan/tradingview';

export function show(container: HTMLElement, existing: ForeignDatafeed) {
  return createChart(container, {
    symbol: 'AAPL',
    interval: '1D',
    datafeed: fromTradingViewDatafeed(existing),
  });
}
```

All options are in [TradingView-style datafeeds](https://candlespan.com/docs/feed-adapter/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
