# @candlespan/compare

Other symbols over that of a Candlespan chart, in percent, as an index or in a pane of their
own.

```sh
npm install @candlespan/core @candlespan/compare @candlespan/toolbar
```

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { compare } from '@candlespan/compare'
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search'

export function show(container: HTMLElement, datafeed: Datafeed, search: SymbolSearch) {
  const chart = createChart(container, {
    symbol: 'ACME',
    interval: '1D',
    datafeed,
    modules: [symbolSearch({ search }), compare({ search })],
  })
  chart.modules.compare?.add({ symbol: 'SPX' })
}
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`. `search` is your function that finds
symbols: `symbol-search.md` has one.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`compare.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
