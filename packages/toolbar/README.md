# @candlespan/toolbar

Controls around the charts of Candlespan. Each has a path of its own, so a page loads only
those that it uses.

```sh
npm install @candlespan/core @candlespan/toolbar
```

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { intervalMenu } from '@candlespan/toolbar/interval-menu'
import { navigation } from '@candlespan/toolbar/navigation'
import { quote } from '@candlespan/toolbar/quote'
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search'

export function show(container: HTMLElement, datafeed: Datafeed, search: SymbolSearch) {
  const modules = [symbolSearch({ search }), quote(), intervalMenu(), navigation()]
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules })
}
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`. `search` is your function that finds
symbols: `symbol-search.md` has one.

- `@candlespan/toolbar/interval-menu`: the intervals of the symbol, with favorites.
- `@candlespan/toolbar/chart-settings`: a form with the settings of the chart.
- `@candlespan/toolbar/symbol-search`: a field that finds symbols.
- `@candlespan/toolbar/navigation`: goes to a date, and back to the latest bar.
- `@candlespan/toolbar/quote`: the last price and its change.
- `@candlespan/toolbar/picture`: a picture of the chart, to copy and to save.
- `@candlespan/toolbar/more`: on a phone, a list for what does not fit.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`interval-menu.md`, `chart-settings.md`, `symbol-search.md`, `navigation.md`, `quote.md`, `picture.md`,
`more.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
