# TradingView-style datafeeds

If you already have a datafeed object for the TradingView charting library, wrap
it:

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

The other settings of your widget are in
[Your widget settings](#your-widget-settings), and the way from the old chart to this
one is in [Move a page over](#move-a-page-over).

It calls `onReady`, `resolveSymbol`, `getBars`, `subscribeBars` and
`unsubscribeBars`. What identifies an instrument must be unique: `ticker`, else
`full_name`, else `name`. It is the `id` of the `SymbolInfo`.

If it has the method `searchSymbols`, its search works in the
[symbol search](symbol-search.md) too:

```ts
import { symbolSearch } from '@candlespan/toolbar/symbol-search';
import { searchFromTradingViewDatafeed, type ForeignDatafeed } from '@candlespan/tradingview';

export const searchOf = (existing: Required<ForeignDatafeed>) =>
  symbolSearch({ search: searchFromTradingViewDatafeed(existing) });
```

It waits for `onReady`, which is called once for a datafeed object, also when
charts use the same one. It asks for all exchanges and types. A match is loaded by
its `ticker`, or by its `full_name` if it has none. One with neither is loaded by
its short name. If that stands for several instruments of the answer, none of them
is shown, so give every item a `ticker`.

Intervals the datafeed lists but does not serve are not offered, and the console names them once.
With `fromTradingViewDatafeed(existing, { builtIntervals: true })` they are built from smaller bars:
`1W` and months from daily bars, seconds, minutes and hours from smaller ones
that divide every session start and the UTC offset of the exchange, in winter and
in summer. So in India `4h` is built from `30m` at most, and is not offered if the
server has only `1h`: nobody can tell whether it counts its hours in UTC.

What your datafeed and its server have to do:

- **Return the open bar too, closed bars at once, and nothing from a cache.** [Gaps](datafeed.md#gaps) says what a trader sees otherwise. For a built interval the same rules count for the smaller bars. If the history ends before the last smaller bar that was received, that bar keeps its last seen state in the built one, and the console says so once per symbol and interval, not `onError`. Right after a load the open built bar may have only one smaller bar. Until it gets a second one, a page that lacks that bar is `invalid-data`.
- Stamp daily bars at 00:00 UTC of their trading day, as [the rules for every datafeed](datafeed.md#rules) say. Weeks and months are built by it. A day that is stamped earlier, for example at midnight in Warsaw, which is 22:00 or 23:00 UTC of the day before, counts for that day, so a week holds the days from Tuesday to the next Monday. The console says once per symbol when a daily bar opens at another time.
- Accept a `to` in the future, because the clock of the device may be slow. The window for the newest page ends one interval after now, and then as many intervals as the page has bars, at most one day. It starts two bars before the page does. If a bar opens later than the clock says, the adapter asks again from that bar on, up to 2000 intervals or 14 days ahead, until nothing newer comes.
- `firstDataRequest` is `true` for every request for the newest page, so also when the chart fills a [gap](datafeed.md#gaps) or asks again with a wider window. Its answer may be empty, for example at night. If you keep the newest bar from it for your live bars, let an empty answer change nothing. A request for the rest of an answer (see the limits) has `false`.
- `getBars` gets `{ from, to, countBack, firstDataRequest }` as its third argument. An older one that takes `from` and `to` one by one needs a wrapper: `getBars: (symbol, resolution, { from, to, firstDataRequest }, onResult, onError) => existing.getBars(symbol, resolution, from, to, onResult, onError, firstDataRequest)`.
- For an exchange that opens at 9:30 list `30` in `intraday_multipliers` if you serve it. With only `1` and `60` its `4h` is built from single minutes, which takes many more requests.
- Answer each call of `onReady`, `resolveSymbol`, `getBars` and `searchSymbols` within 60 seconds. A whole page may need several calls and has 10 minutes.
- After a split, or when live bars were lost, call the reset callback that `subscribeBars` got. It works like a reconnect: the chart fills the [gap](datafeed.md#gaps), and the new bars replace all loaded ones if the whole history was rewritten. After other corrections of old bars call `chart.reload()`, and also where your page called `resetData()` of the TradingView chart.

Limits:

- These datafeeds have no disconnect signal, so while a connection is dead the chart shows its last price as a live one. When live bars come back after a [longer pause](datafeed.md#rules), it says "Not live" while it fills the [gap](datafeed.md#gaps). What was missed in a short pause, such as 5 seconds, stays missing. Your page [can pass on its connection](#when-your-connection-is-lost). Or call the reset callback each time your connection is back: then the gap is filled, but until then the old price looks live.
- A slow clock is noticed only by a bar that has opened between its time and the end of the first window. On `1s` that window reaches 1000 seconds ahead, and 100 when the chart fills a [gap](datafeed.md#gaps). If nothing has traded in it, or in one of the next windows, for example over a weekend, the page ends too early and no error says so. The same happens until the next live bar when a server stops at its own limit just at the time of the slow clock. A clock that is further behind than 20 more requests reach is an error: about 10 hours on `1s`, 27 days on `1m`, and less when the server stops at a limit.
- A `subscribeBars` that throws is reported and [called again](datafeed.md#rules). One that is `async` and rejects is not: the chart stays "Not live" until it loads again, and only the console has the reason.
- Some servers answer from the start of a window and stop at their own limit. So when an answer ends before its window does, the adapter asks for the rest, from the last bar on, until nothing newer comes. If 20 more requests are not enough, the page fails. Where nothing has traded at the end of a window, for example at night, this costs one request. The newest page of days, weeks and months costs it too, unless its last bar has begun just now: the next one can begin earlier than its date.
- A smaller bar that comes late is used while its built bar is open, and for the ten closed ones before it. For an older one it is left out until a later page has it, with a console warning.
- Multi-day and multi-week intervals such as `3D` or `2W`, and intervals above 24 hours that are not days, weeks or months, are not built. They are offered only when the datafeed serves them.
- Bars outside of `session` and `corrections` are left out of built intervals, live ones too. The console says so once, and the chart still counts as live. So `session` has to cover everything that the datafeed sends, also extended hours and the bar of the closing auction. Otherwise a built interval stands at another last price than the smaller one.
- Session history in the `#` format is not read. Intervals below a day are then not built, and built weeks start on Monday.
- A datafeed that sends nothing for a hole in its data is asked again with a wider window, up to 8 times. With `noData` and without `nextTime` that ends where the window has 14 days or more, and with it the history. For bars of `30m` and longer the first window is that long already. So for a longer hole, as in a suspended share or an expired contract, send `nextTime`, the time of the closest older bar, or an empty answer without `noData`. A server that refuses wide windows (for example more than 30 days of `1m`) keeps failing at the end of history.
- A datafeed that ignores `from` and `to` shows only its first page, and no error says so: a right answer at the start of history can look the same.
- Bars before 1970 need a datafeed that honors `countBack`.
- Of the prices only `minmov` and `pricescale` are read, not `fractional`, `minmove2` or a variable tick size. Write such prices with [`priceAxis.format`](options.md#look-and-input).
- **Delayed prices:** the chart says by how much they are late. It reads `delay` and `data_status` once for each symbol.
- **Trading hours** come from `session`, `corrections` and `session_holidays`, for market info and for a VWAP that begins with the session. Without `session_holidays` nobody has told the holidays, and `corrections` alone are not taken for them. Hours that the chart cannot say, such as a session that starts and ends on the evening before, are left out as a whole.
- A wrapper around the adapter must pass the same `SymbolInfo` object to `getBars` and `subscribeBars`. With a copy, a built interval fails to subscribe. Make the wrapper with a spread, `{ ...adapter, getBars }`: any other one has only 60 seconds for a whole page.

## When your connection is lost

If your page knows when the connection of the datafeed is lost, pass it on. The chart then says "Not live" at once, and fills
the [gap](datafeed.md#gaps) when it is back. `connection` stands for what your page has, here with the events `lost` and `back`:

```ts
import type { Datafeed } from '@candlespan/core';
import { fromTradingViewDatafeed, type ForeignDatafeed } from '@candlespan/tradingview';

export function withConnection(existing: ForeignDatafeed, connection: EventTarget & { isLost: boolean }): Datafeed {
  const adapter = fromTradingViewDatafeed(existing);
  return {
    ...adapter,
    subscribeBars(request, handlers) {
      const unsubscribe = adapter.subscribeBars(request, handlers);
      const listening = new AbortController();
      const { signal } = listening;
      connection.addEventListener('lost', () => handlers.onDisconnect(), { signal });
      connection.addEventListener('back', () => handlers.onReconnect(), { signal });
      if (connection.isLost) handlers.onDisconnect();
      return () => {
        listening.abort();
        unsubscribe();
      };
    },
  };
}
```

Send `back` when the datafeed receives live bars again, and not before: the chart asks for what it has missed right then.

## Your widget settings

A chart has no toolbar, so there is nothing to hide. What else your page has set:

| Setting                                       | Here                                                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interval                                      | `interval`, with a unit: `1` is `1m`, `60` is `1h`, `90` is `90m`, `240` is `4h`, `D` is `1D`. Minutes that are whole hours are written as hours.                 |
| Time zone                                     | [`timezone`](options.md). Leave it out for the one of the exchange.                                                                                               |
| Language                                      | The module [`language`](theme-and-language.md).                                                                                                                   |
| Background, grid, colors of candles and wicks | The module [`theme`](theme-and-language.md). A wick has the color of its body, and a body has no border.                                                          |
| Decimals of a price                           | They follow from `minmov / pricescale`, or from [`priceAxis.format`](options.md#look-and-input).                                                                  |
| Studies at the start                          | [`indicators({ initial })`](indicators.md), with those [that come with it](indicators.md#the-ones-that-come-with-it), or your own ones. Colors only as `#rrggbb`. |
| No volume                                     | Do not list the module [`volume`](volume.md).                                                                                                                     |
| No legend, no zoom with the wheel             | `legend: false`, `input: { wheel: false }`                                                                                                                        |

## Move a page over

A migration from the old chart has these parts:

| From the old page                         | Here                                                                                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| The datafeed object                       | Stays as it is. The adapter takes the symbols, the history, the live bars, the search and the trading hours from it.                                  |
| Marks on the bars, such as news or trades | Not read. Give them to the module [`events`](events.md).                                                                                              |
| Built-in studies                          | Those with the same formula have to be added again: [how ours are calculated](indicators.md#how-they-are-calculated).                                 |
| Studies of your own                       | Have to be written again, as [an indicator](indicators.md#write-an-indicator).                                                                        |
| Buttons, panels and menus of your own     | Have to be made again: [a button](custom-button.md), [a panel or a dialog](custom-panel-and-dialog.md), [the menu of a right click](context-menu.md). |
| Saved layouts, templates and drawings     | Cannot be read. Your traders begin with empty ones, so tell them before you switch.                                                                   |

This order shows problems early:

1. Put a chart with the adapter on a test page. Take one symbol, no modules, and an `onError` that writes to the console. What breaks a rule of the [datafeed](datafeed.md#rules) shows there.
2. Compare the last bars with those of the old chart, on every interval that you offer and also after the market has closed. Then cut the connection for a minute and compare again.
3. Add the modules, your colors and the language. The table above and [Use modules](using-modules.md) say which.
4. Decide where the settings of a trader are [saved](saving.md), before the first one uses it.
5. Show it to a few customers, with a switch back to the old chart. Keep that switch until nobody needs it.

With a datafeed of another library, or with none, skip the adapter and write a
[datafeed](datafeed.md) of three functions. The rest of the order is the same.

TradingView is a trademark of its owner. candlespan is not affiliated with it and
contains none of its code.
