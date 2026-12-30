# The template Ledger

A page around the chart as source: symbol search, price, intervals, chart types and
indicators in a bar, and on a phone in a dock below the chart. Copy it, and it is yours:

```sh
npm install @candlespan/core @candlespan/chart-types @candlespan/indicators @candlespan/toolbar
cp -r node_modules/@candlespan/core/templates/ledger src/chart
cp node_modules/@candlespan/core/examples/vite/src/datafeed.ts src/datafeed.ts
```

The second file has live prices of Binance, to begin with. **Anyone who ships them has to check
Binance's terms.** Put what is in `src/chart/ledger.html` into an element of your page with a
height, such as `<div style="height: 100dvh">`, and start it from `src/main.ts`:

```ts
import type { SymbolSearch } from '@candlespan/toolbar/symbol-search';
import { ledger } from './chart/ledger';
import './chart/ledger.css';
import { createDatafeed } from './datafeed';

// Yours asks your server. These are three pairs that the datafeed knows.
const pairs = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
const search: SymbolSearch = async (text) =>
  pairs.filter((symbol) => symbol.includes(text.toUpperCase())).map((symbol) => ({ symbol }));

ledger(document.querySelector<HTMLElement>('.ledger')!, {
  datafeed: createDatafeed(window),
  search,
  symbol: 'BTCUSDT',
});
```

For React there is [`ledger-react`](../ledger-react/README.md).

## What to change where

|                                         |                                                                                                                                                                                   |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colors, font of the chart, roundness    | The [theme](../../docs/theme-and-language.md) in `ledger.ts`. The CSS takes its colors from there, so one change is enough. Two themes to pick from: `themes` in place of `theme` |
| Where the controls stand                | `ledger.html` and `ledger.css`. Our controls stand in the element that they get as [`place`](../../docs/using-modules.md#in-your-own-page)                                        |
| Which controls there are                | `modules` in `ledger.ts`. For [a button](../../docs/custom-button.md), [a panel or a dialog of yours](../../docs/custom-panel-and-dialog.md) add a line                           |
| A control of your own in place of ours  | `controls: false` for ours, and the API of the module, such as `chart.modules.chartType?.use('line')`                                                                             |
| The values of the bar under the pointer | `legend: false`, and [`onReadout`](../../docs/options.md#what-the-chart-shows) for a place of your own                                                                            |

Drawing, data, formats, the keyboard and errors are not in here. They stay in the
library, and a new version repairs them without a change of your copy.

## All buttons in a rail at the left

Add this to `ledger.css`:

```css
@media (min-width: 640px) {
  .ledger {
    grid-template: 'symbol symbol' auto 'tools plot' minmax(0, 1fr) / 56px minmax(0, 1fr);
  }

  .ledger-bar {
    display: contents;
  }

  .ledger-symbol {
    position: relative;
    z-index: 2;
    grid-area: symbol;
    padding: 6px 8px;
  }

  /* Lists open to the right, over the plot. */
  .ledger-tools {
    --candlespan-popup-top: 0;
    --candlespan-popup-left: 60px;
    --candlespan-popup-width: 300px;
    position: relative;
    z-index: 1;
    grid-area: tools;
  }

  .ledger-buttons {
    flex-direction: column;
  }
}
```

## Updates

A new version of the library does not change your copy, and does not need to. The
template comes with the package, so to see what is new in it, compare the two:

```sh
diff -r node_modules/@candlespan/core/templates/ledger src/chart
```
