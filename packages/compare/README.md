# @candlespan/compare

Other symbols over that of a Candlespan chart, in percent, as an index or in a pane of their
own.

[Documentation](https://candlespan.com/docs/compare/) · [API](https://candlespan.com/api/compare/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/compare @candlespan/toolbar
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { compare } from '@candlespan/compare';
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search';

export function show(container: HTMLElement, datafeed: Datafeed, search: SymbolSearch) {
  const chart = createChart(container, {
    symbol: 'ACME',
    interval: '1D',
    datafeed,
    modules: [symbolSearch({ search }), compare({ search })],
  });
  chart.modules.compare?.add({ symbol: 'SPX' });
}
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/). `search` is your function that finds
symbols: [Symbol search](https://candlespan.com/docs/symbol-search/) has one.

All options are in [Comparing symbols](https://candlespan.com/docs/compare/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
