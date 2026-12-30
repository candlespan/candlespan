# Comparing symbols

Shows other symbols over that of the chart, as lines in percent. A trader adds
and removes them.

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

`search` is the function of [the symbol search](symbol-search.md). With it there
is a button `Compare` above the chart. It turns into a search field, and a match
that is picked is added. While nothing is typed, the field lists what is compared,
and a click removes it. So does the button in the row of a symbol. After a removal a
row offers "Undo" for 10 seconds. In a chart that is less than 480 px wide the field
lies over the whole row, so it closes after each pick. Without `search` your page adds
symbols, with `chart.modules.compare`.

The other button in the row opens a small menu with the color of the symbol, and
whether it stands in percent with the main one or in a pane of its own.

## What a line says

- **Everybody counts from the same bar**: the first visible one at which all symbols have a price, or the day that was picked with [the price scale](scales.md). The axis writes percentages as long as something is compared, or an index that begins at 100 if a trader has chosen that one, and the legend says since when.
- The row of a symbol has its percentage and its real price at the crosshair, or the newest ones. The percentage is that of the axis. It is never calculated a second time.
- A price from another day has its date behind it, for example when one exchange has a holiday. When the last bar of the chart is closed and the other symbol trades on, the row also has its newest price.
- `Not live`, `Loading`, `First price: …`, `No percentage` or `No index`, and the reason of a failure stand in the row. A tag on the axis is gray while its prices are not live. The name stands beside it, in the picture. Tags that would cover each other or the last price stand one below the other, as near to their lines as there is room.
- On a phone all rows stand in one line. If they do not fit, the real prices go first, and the button at its end opens a list with everything.
- Each symbol is loaded in the interval of the chart. One that has bars at other times is matched by its last bar that opened no later, and days, weeks and months by date.

A percentage can depend on the interval: a market that closes at another hour has
another daily close than the last one before that moment on `5m`.

## Options

| Option      | Default      |                                                                                                         |
| ----------- | ------------ | ------------------------------------------------------------------------------------------------------- |
| `search`    | none         | The field above the chart. Without it there is none.                                                    |
| `initial`   | none         | What is compared for a trader who has never changed the list: `[{ symbol: 'SPX' }]`.                    |
| `max`       | 5            | How many can be added, 1 to 20. Each one loads its own history and has its own subscription.            |
| `colors`    | five of ours | Given out in this order. One that cannot be seen on the background is mixed with the color of the text. |
| `datafeeds` | none         | See below.                                                                                              |
| `onChange`  | none         | Gets the whole list after every change.                                                                 |
| `controls`  | `true`       | The field, the buttons in the rows and the undo.                                                        |
| `legend`    | `true`       | `false`: a symbol has a row only while something is wrong or missing.                                   |

`chart.modules.compare` has `active`, `add`, `change`, `remove`, and `update` for all
options except `initial`. An item has a `symbol`, a `color` and a `pane`. With
`pane: 'own'` a symbol stands in a pane below, with its real prices. With `hidden: true` it
is not drawn and does not count for the scale. It stays in the list and in the legend, and traders
set it with [the menu of a right click](context-menu.md).

`open(button)`, `close()` and `isOpen` are for [our field at a button of yours](using-modules.md#open-our-lists-from-your-own-button), also with
`controls: false`. Without `search` there is no field.

The list is part of [what a trader has set](options.md#what-a-trader-has-set), so it
is there again after a reload if your page saves that.

## Several datafeeds

By default a symbol comes from the datafeed of the chart, and follows it to another
one. But if your page changes the symbol and the datafeed together, the same name can
be another company there: then its line goes, and its row says `Not from the data source of the chart`
and has a button that loads it from the new one. If the symbols of a page come from several, name all of them, that of the chart
too. A match, an entry of `initial` and `add` then say from which one a symbol is:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { compare } from '@candlespan/compare';

export function show(container: HTMLElement, stocks: Datafeed, indexes: Datafeed) {
  const compared = compare({ datafeeds: { stocks, indexes }, initial: [{ symbol: 'SPX', datafeed: 'indexes' }] });
  return createChart(container, { symbol: 'ACME', interval: '1D', datafeed: stocks, modules: [compared] });
}
```

After a new login give the chart its new datafeed first, then call `update({ datafeeds })`.
Where two datafeeds have a symbol of the same name, the controls add that of its
datafeed: `ABC (indexes)`. What was saved with a name that a page does not know is kept. Its row says
`Not available here`.
