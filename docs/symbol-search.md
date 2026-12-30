# Symbol search

A field above the chart. It shows the current symbol, and what a trader types
into it opens a list of matches. You give it a function that searches:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search';

// Replace it with a call to your own server.
const search: SymbolSearch = async (text, signal) => {
  const response = await fetch(`/api/symbols?text=${encodeURIComponent(text)}`, { signal });
  if (!response.ok) throw new Error(`The search answered ${response.status}`);
  return response.json(); // [{ symbol: 'NASDAQ:AAPL', name: 'AAPL', description: 'Apple Inc.', exchange: 'NASDAQ' }]
};

export function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, {
    symbol: 'NASDAQ:AAPL',
    interval: '1D',
    datafeed,
    modules: [symbolSearch({ search })],
    onChange: ({ symbol }) => console.log(symbol), // also after a pick: an order ticket must not stay on the old one
  });
  chart.modules.symbolSearch?.open(); // for example for a shortcut of your page
  return chart;
}
```

Of a match only `symbol` is required. It goes to `resolveSymbol` of your
datafeed when the match is picked, so it has to be **unique**. Matches that
differ but have the same `symbol` are all left out, because picking one could
load the other. `name` is what the trader sees, by default the symbol, and
`exchange` and `description` stand next to it. Fill them in if a name exists more
than once. Matches that look the same show their `symbol` too.

| Option        | Default            |                                                                                                                              |
| ------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `search`      | required           | `(text, signal) => Promise<SymbolMatch[]>`. Return `[]` for no matches, and throw or reject for a failure.                   |
| `delay`       | 250                | Milliseconds from the last key to the search.                                                                                |
| `limit`       | 50                 | How many matches the list shows. If the answer has more, its last line says so.                                              |
| `placeholder` | `'Search symbols'` | In the empty field. A language module translates it if its `texts` have it.                                                  |
| `place`       | `'top'`            | Where the field stands: `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                    |
| `controls`    | `true`             | `false`: no field above the chart. Your page [opens it](using-modules.md#open-our-lists-from-your-own-button) with `open()`. |

`symbolSearch(options)` sets what every chart starts with,
`chart.modules.symbolSearch.update(options)` changes one chart: what you leave out
stays as it is, and `undefined` puts an option back to its default. `search` has
none. A wrong value or an unknown name throws.

- `text` has no spaces around it and is never empty. `signal` is aborted as soon as nobody waits for the answer: after the next key, when the field is left, and when the chart is destroyed. Late answers are ignored anyway.
- With the keyboard: arrow down opens the list and goes through it, page down and page up in larger steps, Enter shows the highlighted match, Escape closes the list, and a second Escape brings the current symbol back. Enter without a highlight takes the match whose whole symbol or name was typed, also when the answer is still on its way. If there is none, or more than one, such as a company on two exchanges, it does nothing, so nobody gets a symbol that was not chosen.
- What the trader types stays while the chart loads, reloads or is changed by your page. After a pick, or when the field is left, also by a press or tap anywhere else, it shows the symbol of the chart again: `name` of the `SymbolInfo`, or `symbol` while there is none.
- A search that fails shows "Search failed" and goes to `onError` as `module-error`. The field still works, and arrow down searches again. An answer that is not a list counts as a failure too. Matches without a `symbol`, and different ones with the same `symbol`, are left out and reported. If nothing else is found, the search has failed.
- Text from your server is only ever shown as text, never as HTML.

For a TradingView-style datafeed see [its page](tradingview.md).
