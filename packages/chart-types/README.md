# @candlespan/chart-types

The prices of a Candlespan chart as bars, a line, an area, Heikin Ashi and more, and on a
logarithm, in percent or as an index.

[Documentation](https://candlespan.com/docs/chart-types/) · [API](https://candlespan.com/api/chart-types/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/chart-types
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { bars, candles, chartType, line } from '@candlespan/chart-types';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const types = chartType({ available: [candles, bars, line] });
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [types] });
  chart.modules.chartType?.use('line'); // 'area' would be a compile error here
}
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

- `@candlespan/chart-types/scales`: the price scale: linear, logarithm, percent, index.

All options are in [Chart types](https://candlespan.com/docs/chart-types/), [Price scale](https://candlespan.com/docs/scales/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
