# @candlespan/toolbar

Controls around the charts of Candlespan. Each has a path of its own, so a page loads only
those that it uses.

[Documentation](https://candlespan.com/docs/) · [API](https://candlespan.com/api/toolbar/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/toolbar
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { navigation } from '@candlespan/toolbar/navigation';
import { quote } from '@candlespan/toolbar/quote';
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search';

export function show(container: HTMLElement, datafeed: Datafeed, search: SymbolSearch) {
  const modules = [symbolSearch({ search }), quote(), intervalMenu(), navigation()];
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules });
}
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/). `search` is your function that finds
symbols: [Symbol search](https://candlespan.com/docs/symbol-search/) has one.

- [`@candlespan/toolbar/interval-menu`](https://candlespan.com/docs/interval-menu/): the intervals of the symbol, with favorites.
- [`@candlespan/toolbar/chart-settings`](https://candlespan.com/docs/chart-settings/): a form with the settings of the chart.
- [`@candlespan/toolbar/symbol-search`](https://candlespan.com/docs/symbol-search/): a field that finds symbols.
- [`@candlespan/toolbar/navigation`](https://candlespan.com/docs/navigation/): goes to a date, and back to the latest bar.
- [`@candlespan/toolbar/quote`](https://candlespan.com/docs/quote/): the last price and its change.
- [`@candlespan/toolbar/picture`](https://candlespan.com/docs/picture/): a picture of the chart, to copy and to save.
- [`@candlespan/toolbar/more`](https://candlespan.com/docs/more/): on a phone, a list for what does not fit.

Each link has all options. The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
