# @candlespan/chart-types

The prices of a Candlespan chart as bars, a line, an area, Heikin Ashi and more, and on a
logarithm, in percent or as an index.

```sh
npm install @candlespan/core @candlespan/chart-types
```

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { bars, candles, chartType, line } from '@candlespan/chart-types'

export function show(container: HTMLElement, datafeed: Datafeed) {
  const types = chartType({ available: [candles, bars, line] })
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [types] })
  chart.modules.chartType?.use('line') // 'area' would be a compile error here
}
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`.

- `@candlespan/chart-types/scales`: the price scale: linear, logarithm, percent, index.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`chart-types.md`, `scales.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
