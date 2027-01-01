# Datafeed

A datafeed is an object of yours that gives a chart its prices: the symbol, its
history and its live bars. To start from code that works, copy
[`examples/vite/src/datafeed.ts`](../examples/vite/src/datafeed.ts): history over
HTTP, live bars from one WebSocket that all charts share, and reconnects. It speaks to a
real exchange. For a server of your own
[`examples/websocket/datafeed.ts`](../examples/websocket/datafeed.ts) is shorter: it says when
prices are old, connects again and lets the chart fill the gap. Then [check your feed](#check-your-feed)
in four steps. If you have a datafeed for the TradingView charting library, see
[TradingView-style datafeeds](tradingview.md) instead.

```ts
import type { Interval, SymbolInfo } from '@candlespan/core';

export interface Datafeed {
  resolveSymbol(symbol: string, signal: AbortSignal): Promise<SymbolInfo>;
  getBars(request: BarsRequest, signal: AbortSignal): Promise<readonly Bar[]>; // oldest first, the open bar too
  subscribeBars(request: LiveRequest, handlers: LiveHandlers): () => void; // returns unsubscribe, and no promise
}

export interface Bar {
  time: number; // when the bar opens, in milliseconds UTC
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number | undefined;
  closed?: boolean | undefined; // true: nothing of it changes any more
}

export interface LiveRequest {
  symbol: SymbolInfo;
  interval: Interval;
}

export interface BarsRequest extends LiveRequest {
  before?: number | undefined; // only bars that opened earlier. Missing: the newest ones
  limit: number;
}

export interface LiveHandlers {
  onBar(bar: Bar): void; // the whole bar as it is now, with each change
  onDisconnect(): void; // the chart says "Not live"
  onReconnect(): void; // the chart asks `getBars` for what it has missed
}
```

`@candlespan/core` exports all of these types. If you write your datafeed as a class,
use the last three for its parameters: TypeScript does not take their types from
`implements Datafeed`.

A `SymbolInfo` has `id` (unique, passed back to you), `name` (shown in the
legend), `tickSize` (smallest price step, for example `0.01`), `timezone` (IANA
name of the exchange) and `intervals` (what this symbol can be shown in). The
optional `currency`, such as `USD`, is for modules that show several symbols.
Prices that are finer than `tickSize` are rounded in the legend, on the axis and
under the crosshair. So `tickSize` has to fit the finest bar: history that is
adjusted for splits can be finer than the prices of today.

**If your prices are delayed, say so with `delayed`:** the milliseconds that they are behind, `true` when you do not
know how many, or `'end-of-day'`. The chart then says "Delayed by 15 min" next to them, and so do the
[quote](quote.md), a [compared symbol](compare.md) and the `notices` of [`onReadout`](#the-last-price-for-your-page).
`live` still tells of the connection alone. [Alerts](alerts.md) judge the prices when they come, so they fire as late.

The [volume module](volume.md) draws the `volume` of a `Bar`. `closed: true` says
that nothing of this bar changes any more. Without it a bar counts as closed when
the next one has begun. The chart draws nothing by it. It is for a study that is
asked once per closed bar: with it the study learns of the last bar of a session
at once, and not with the first bar of the next session.

## Rules

History:

- All times are Unix **milliseconds** UTC. `time` is when the bar opens.
- For `D`, `W` and `M` intervals, `time` is midnight UTC of the trading day.
- A week has the date of its first day, or of its first trading day, and never that of its last one: Saturday and Sunday count for the week that follows.
- A daily bar closes at the last price of its day. Otherwise a percentage from the start of a day has another number on `1D` than on `5m`.
- `getBars` returns the newest bars older than `before` (`before` itself is not included), oldest first. Other bars are cut off. A page with newer bars and no older one is `invalid-data`, because `before` was ignored.
- Without `before`, it returns the latest bars, including the open one, as they are now: see [Gaps](#gaps).
- `limit` is 1000, or 100 for the newest page when the chart fills a [gap](#gaps). It may return fewer bars. If you cap the answer, keep the newest bars, not the oldest.
- **An empty array means there is no older history.** The chart stops asking. Only after an empty first page it asks once more, for bars before the first live one. If a request fails, reject instead. If your data has a hole, return the bars from before it.
- The chart can ask for the same bars again, also for those that came live: above [`view.maxBars`](options.md#look-and-input) it lets the oldest ones go.
- Every price and time is a finite number, `high` is not below `low`, `closed` is `true`, `false` or missing, and times are strictly ascending. A page that breaks this is rejected as a whole, also for one bar of 1000: see [A server with bad bars](#a-server-with-bad-bars). The chart does not check that a price is above 0, or that `open` and `close` lie between `high` and `low`. [Check timestamps in a CSV file](https://candlespan.com/examples/csv-candlestick-chart/) shows such mistakes with their line.
- A `volume` that is no finite number, such as `null` or `"100"`, counts as none, also in a live bar. The bar itself stays, and nothing reports it.
- If you send `closed` with live bars, send it in your history too. A page without it leaves a closed bar closed as long as its prices and its volume are the same. But when a page replaces all bars, as after `reload()` or a [gap](#gaps) that is too long, only the page counts, and without the field the last bar of a closed market counts as open.

Live data:

- `subscribeBars` returns a function that ends the subscription, so it must not be `async`: anything else that it returns, such as a promise, counts as a failed call.
- `onBar` receives the full current state of a bar, not a single trade.
- **Send a bar once more when it has closed.** The last trades of a minute can come after your last message about it, and then its close and its volume stay wrong on a chart that is live. If your server sends only the open bar, [ask for the closed one](#a-server-that-sends-only-the-open-bar).
- A bar with the time of the last bar replaces it. A newer one is appended. An older one is put in its place, so you can correct a closed bar. But one from before the first bar that this subscription has brought, or from before the oldest loaded bar, is dropped. One that repeats the last one you sent with that time brings no prices back, because a page may have corrected them since: with `closed: true` it closes the loaded bar if that has the same prices and volume. The console warns once about older bars, but not about one that only adds `closed: true`.
- An invalid live bar is dropped and reported through `onError`.
- After three older or invalid bars in a row the price stands still, so the chart shows "Not live" and reports it once as `invalid-data`. An older bar that only repeats a loaded one, or the last one you sent with that time, does not count. With the next good bar, or your next `onReconnect`, the chart fills the [gap](#gaps) and is live again. It waits 1 second before that request, and 2, 4, 8, 16 and then 30 seconds when it happens again within 10 seconds of the last one.
- Call `onDisconnect` when live data stops and `onReconnect` when it is back. The chart cannot detect a dead connection itself. **A datafeed that never calls them can show a stale price without a warning.** If you have no live connection yet when `subscribeBars` is called, call `onDisconnect` right away, and `onReconnect` once you are connected.
- When live bars come back after a silent pause, for example because a laptop slept, the chart fills the [gap](#gaps) also without the two calls. It does so after more than 30 seconds without a bar if the next one is more than one interval newer than the last, and after more than 5 minutes if it is newer at all. What was missed in a shorter pause stays missing, so call `onDisconnect` and `onReconnect` for every pause that you know of.
- After a sleep of the device or of a frozen page the chart waits for no live bar. Within a second it says "Not live" and fills the [gap](#gaps). It counts as a sleep when nothing has run for more than 5 seconds. Another tab for a short time is none, but after some minutes a browser hardly runs the timers of a hidden page, and that looks the same unless live bars go on, at least one every 5 seconds for any chart of the page. So in a quieter market the chart also asks once when a trader comes back to it then, and never while it is hidden. If your history never has the open bar, that takes the 7 seconds of a [gap](#gaps). After this it is live again, so if your connection did not survive the sleep, say so with `onDisconnect`.

Symbols and intervals:

- `id` is unique per instrument.
- `id` is a string that is not empty, also when your server has a number there, `name` a string, `tickSize` a finite number above 0, `timezone` a known IANA name and `intervals` an array. Otherwise the symbol is `invalid-data` and is not retried.
- An interval that is not in `intervals` is not requested. The chart shows "Interval not available", and `onError` hears which ones there are.

Failures:

- **Traders read the message of your `Error`.** Until the first page is there it stands on the chart with a Retry button, so write `No prices at the moment` and not `HTTP 503`. For [data that breaks a rule](#rules) the chart says "The data could not be read", and only `onError` has the details.
- A failed `resolveSymbol`, `getBars` or `subscribeBars` is reported and retried after 1, 2, 4, 8 and 16 seconds, then every 30 seconds. While older history fails, the left side of the chart is empty, and only `onError` hears of it.
- `getBars` and `resolveSymbol` have 60 seconds to answer, and 30 where only [alerts](alerts.md) need them. Then the call counts as failed, `signal` is aborted, and an answer that still comes is ignored.
- **A symbol that does not exist is asked for again too**, because the chart cannot tell it from a server that is down. Your message is there at once, and Retry asks at once. Answer such a call without much work.
- While a `reload()` fails, the loaded bars stay, marked "Not live", and only `onError` has the message. After a change of the `datafeed` the chart shows the message and no old bars, because the same name can be another symbol there.
- Pass `signal` to `fetch`, so that a request that was given up does not keep its connection. Late answers are ignored anyway. It can also abort after your answer, so what a listener of your own does has to be harmless then.

## What you see, and what to do

`onError` gets each error with a `code` and a `message`, which says what was wrong. Without
`onError` it goes to the console. [Errors](options.md#errors) has all codes.

| You see                                                    | `code`                 | What to do                                                                                                               |
| ---------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Nothing, and the console says that the chart has no height |                        | Give its element a `height`: [Height](embedding.md#height)                                                               |
| `Invalid interval: "1d"`                                   | thrown                 | Write days, weeks and months as `1D`, `1W` and `1M`. `1m` is a minute                                                    |
| "Interval not available"                                   | `interval-unavailable` | Name it in `intervals` of `resolveSymbol`, or [build it](#intervals-that-you-do-not-have)                                |
| "The data could not be read"                               | `invalid-data`         | Send bars oldest first, each time once, and with `before` only older ones. All [rules](#rules)                           |
| A text of yours, and Retry                                 | `datafeed`             | A function of the datafeed has thrown, rejected or not answered. The text is the message of its `Error`                  |
| "No data"                                                  |                        | The first `getBars` gave `[]`, which means that there is no history. Reject when a request has failed                    |
| Bars in January 1970                                       |                        | `time` is in seconds. Multiply it by 1000                                                                                |
| "Not live"                                                 |                        | `onDisconnect` was called and `onReconnect` was not, or the newest page [lacks a bar](#gaps)                             |
| "Not live" again and again                                 | `invalid-data`         | Live bars are older than the last one or broken. Send the whole bar, with the time when it opened                        |
| A price that stands still and looks live                   |                        | Nobody called `onDisconnect`: the chart cannot see your connection                                                       |
| No volume below the candles                                |                        | The bars have no `volume`                                                                                                |
| In React everything loads again and again                  |                        | Create the datafeed and the modules once, see [Why does it keep loading again?](react.md#why-does-it-keep-loading-again) |

## Trading hours

`hours` of a `SymbolInfo` is optional and says when the symbol has bars. The chart itself
does without it, and hands it to modules in `state.info`. A table on your server is enough:

| Market                                   | `timezone`         | `week`                                           |
| ---------------------------------------- | ------------------ | ------------------------------------------------ |
| Share in New York                        | `America/New_York` | `mon` to `fri`: `['09:30-16:00']`                |
| Share in Tokyo, with a break             | `Asia/Tokyo`       | `mon` to `fri`: `['09:00-11:30', '12:30-15:30']` |
| Future that begins on the evening before | `America/New_York` | `mon` to `fri`: `['18:00-17:00']`                |
| Currency pair                            | `America/New_York` | `mon` to `fri`: `['17:00-17:00']`                |
| Crypto                                   | any                | `hours: '24/7'` in place of a week               |

```ts
import type { SymbolInfo } from '@candlespan/core';

const day = ['09:30-16:00'];

export const acme: SymbolInfo = {
  id: 'ACME',
  name: 'ACME',
  tickSize: 0.01,
  timezone: 'America/New_York',
  intervals: ['1m', '1h', '1D'],
  hours: {
    week: { mon: day, tue: day, wed: day, thu: day, fri: day },
    exceptions: { '2026-12-24': ['09:30-13:00'], '2026-12-25': [] },
  },
};
```

- A day is the trading day. An end that is not after its start makes the session begin on the evening before, and one after midnight goes on from 24:00: `'09:00-25:30'`.
- `exceptions` are holidays and short days. Without it nobody knows them, and `{}` says that there are none.
- A list of exceptions counts to the end of the year of its last date, or up to that date if it lies in the first ten days of January. So the coming year has to be in it before the old one ends.

## Intervals that you do not have

If your server has only some intervals, the chart offers only those. To build the others in
the browser, ask for it: `builtIntervals` returns the same datafeed with more of them, each built from the one that you name:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { builtIntervals } from '@candlespan/core/built-intervals';

export function showChart(container: HTMLElement, datafeed: Datafeed) {
  return createChart(container, {
    symbol: 'ACME',
    interval: '5m',
    datafeed: builtIntervals(datafeed, { '5m': '1m', '15m': '1m', '4h': '30m', '1W': '1D', '1M': '1D' }),
  });
}
```

[Inspect the minutes inside a five-minute candle](https://candlespan.com/examples/built-intervals/) shows it with the rows of a server.

A symbol gets an interval when it has the smaller one and not yet that one. So one table
does for all symbols, and what your server learns later is taken from there.

| Built                         | From                                     |
| ----------------------------- | ---------------------------------------- |
| Up to a day: `5m`, `4h`, `1D` | Seconds, minutes or hours that divide it |
| `1W`                          | `1D`                                     |
| Months: `1M`, `3M`            | `1D`, or months that divide them         |

Any other pair throws, and so does one that is built from a built one: name `1m` for both `5m` and `15m`.

- **All but months need the [`hours`](#trading-hours) of the symbol**, also `'24/7'`. The bars of a day begin anew with each session: the first `1h` bar in New York opens at 09:30, and the last bar before a break or the close can be shorter. Without `hours` the interval is not offered, and the console says so once.
- What trades outside of `hours` is in no built bar. So put the closing auction and extended hours into them if you send those bars.
- The smaller bars must not reach over the start of a session. With a session from 09:30, `4h` needs `30m` or less, and from `1h` it is not offered. The console says that too.
- `1D` has the date of its trading day, also when the session begins on the evening before. A week begins on Monday, and on Sunday where the market is open on Sunday and closed on Saturday.
- A live bar of yours can also correct one of the last ten bars that have closed since the chart began to get live prices. After a [gap](#gaps) the ones from before it count only if the newest page has them whole: in a market that never closes 1000 bars of `1m` have the last three or four closed ones of `4h`, and none of `1D`. Any other one counts after the next load, such as `chart.reload()`.
- One page can take many requests to your server: `4h` from `1m` has 240 of its bars in one. Choose the largest one that fits.
- A whole built bar has to come within 20 answers of your server, or the page fails: `1D` from `1s` of a market that never closes does with a server that sends at most 1,000 bars per answer. Then build from a larger interval, such as `1m`, or send more bars per answer.
- All [rules](#rules) count for the smaller bars, above all to return the open bar and nothing from a cache.
- A wrapper of yours around it has to hand on the same `SymbolInfo` object, and is made with a spread: `{ ...built, getBars }`.

## What the chart does with it

It calls `resolveSymbol`, then `getBars`, then `subscribeBars`, and in a quiet
market [`getBars` once more](#gaps). A change of only
the `interval` starts with `getBars` and passes the same `SymbolInfo` object
again. Another `symbol` or `datafeed`, `reload()` and the Retry button ask
`resolveSymbol` again. A new connection can take longer than the history, so
open yours in `resolveSymbol` and keep it for the next subscription, as
[`examples/vite/src/datafeed.ts`](../examples/vite/src/datafeed.ts) does.

`chart.destroy()` aborts what is still asked and calls the function that
`subscribeBars` has returned. It knows nothing of your connection: close that
yourself when no chart needs it any more.

## More than one symbol

A module can [load other symbols](modules.md#another-symbol) beside that of the
chart. Your datafeed sees one more `resolveSymbol`, one more history and one more
subscription for each, at the same time as those of the chart and in the same
interval. So one connection has to carry several subscriptions.

- **All symbols of a chart need the same adjustment for dividends and splits.** If only one of them has it, the wrong one comes out ahead in a comparison, and the chart cannot see that.
- Daily bars of two countries have the same date and not the same moment: a day in Tokyo is over before the one in New York begins. The chart puts them together by their date.
- Weeks are matched by date too, so they have to be stamped as in the [rules](#rules).
- If your page has several datafeeds, or changes them, give each one a name of its own in your code, and pass it to the module that loads the symbol. Then `ACME` of one exchange never becomes that of another one.

## The last price for your page

For a price next to the chart use the option [`onReadout`](options.md#what-the-chart-shows).
It gives what the chart itself shows: the last price of its symbol, whether that is live,
and nothing for a symbol that still loads.

```ts
import { createChart, type Datafeed } from '@candlespan/core';

export function showWithPrice(container: HTMLElement, datafeed: Datafeed) {
  const price = document.createElement('p');
  container.before(price);
  return createChart(container, {
    symbol: 'ACME',
    interval: '1m',
    datafeed,
    onReadout(readout) {
      price.textContent = readout && `${readout.symbol} ${readout.last.text}${readout.live ? '' : ' (not live)'}`;
    },
  });
}
```

- **Do not take it from the bars that your datafeed hands over.** The chart also asks it for [other symbols](#more-than-one-symbol), such as one that a trader compares, and it refuses bars that break the [rules](#rules). A price from there can be of another symbol, or one that the chart does not show.
- **A chart that nobody sees gives no new price.** With `display: none` you get `null` until the chart is shown again. In a tab in the background the last price stays as it was, and the newest comes when the trader is back. Only `null` for another symbol and `live: false` still come there. So a price in the title of the page would be old while the trader reads it: take that one from your own server, without the chart.
- [`quote`](quote.md) is a ready price above the chart, with its change since a day before.

## A server with bad bars

If your server can send a bar twice, out of order or broken, clean its answer:

```ts
import type { Bar } from '@candlespan/core';

/** Oldest first and without broken bars. Of two with the same time the later one counts. */
export function cleaned(answer: readonly Bar[]): Bar[] {
  const isGood = (bar: Bar | null) =>
    !!bar &&
    [bar.time, bar.open, bar.high, bar.low, bar.close].every(Number.isFinite) &&
    bar.high >= bar.low &&
    bar.low > 0; // leave this line out for what can cost 0 or less, such as a spread or some futures
  // `closed` can be true, false or missing. Anything else, such as "false" or null, would spoil the whole page.
  const known = (bar: Bar): Bar => (typeof bar.closed === 'boolean' ? bar : { ...bar, closed: undefined });
  const good = new Map(answer.filter(isGood).map((bar) => [bar.time, known(bar)]));
  if (answer.length && !good.size) throw new Error('No prices at the moment');
  return [...good.values()].sort((a, b) => a.time - b.time);
}
```

- Throw if nothing is left: an empty array would end the history for good.
- Log what you leave out. Nobody can see on the chart that a bar is missing.
- Hand broken live bars on as they are. The chart drops them, and has to count them to say "Not live".

## A server that sends only the open bar

Many streams send the open bar about once a second and never say how it ended. This wrapper asks your history for
the bar before as soon as the next one begins, and corrects it:

```ts
import type { Datafeed } from '@candlespan/core';

export function withClosedBars(datafeed: Datafeed): Datafeed {
  return {
    resolveSymbol: (symbol, signal) => datafeed.resolveSymbol(symbol, signal),
    getBars: (request, signal) => datafeed.getBars(request, signal),
    subscribeBars(request, handlers) {
      const ended = new AbortController();
      let newest = Infinity;
      let isUp = true; // until your feed says something else
      const stop = datafeed.subscribeBars(request, {
        onDisconnect() {
          isUp = false;
          handlers.onDisconnect();
        },
        onReconnect() {
          isUp = true;
          handlers.onReconnect();
        },
        onBar(bar) {
          handlers.onBar(bar);
          const isNext = bar.time > newest;
          newest = bar.time;
          if (isNext) void correct(bar.time);
        },
      });
      async function correct(before: number) {
        try {
          const last = (await datafeed.getBars({ ...request, before, limit: 1 }, ended.signal)).at(-1);
          if (last && !ended.signal.aborted) handlers.onBar({ ...last, closed: true });
        } catch {
          // While your feed is down the chart must not look live. It asks for what it has missed after the `onReconnect` of the feed.
          if (ended.signal.aborted || !isUp) return;
          // The chart asks for what it has missed, and again until there is an answer.
          handlers.onDisconnect();
          handlers.onReconnect();
        }
      }
      return () => {
        ended.abort();
        stop();
      };
    },
  };
}
```

- Pass `withClosedBars(datafeed)` to the chart, and make it once like the datafeed itself.
- Your history has to know the closed bar at that moment. If it is some seconds late, wait as long before you ask.
- The first time that a correction changes a bar, the console says that an older bar has come. That is only a hint.

## Check your feed

Do this once with your own server, a symbol that trades now, and the console and the network tab
of the browser open. When a step fails, look at what stands below it, and then into
[What you see, and what to do](#what-you-see-and-what-to-do).

1. **Load the chart.** The last candle is the open bar, with the price that your server has now.
   After a second or two the legend does not say "Not live".
   - The last candle is missing or old: `getBars` leaves the open bar out, or its answer comes from a cache.
2. **Wait for a trade in the same interval.** The close in the legend changes, and no candle is added.
   - Nothing moves: `onBar` is not called, or the console has the error.
   - The legend says "Not live": `time` has to be when the bar opened, and not when the trade was. Or `getBars` leaves the open bar out.
   - Wait for the next bar, and compare the closed one with your history. Its close or volume differs:
     your server [sends only the open bar](#a-server-that-sends-only-the-open-bar).
3. **Break the connection**: stop the live server, or turn the network off. The legend says "Not live", and the price stays.
   - It still looks live: nobody calls `onDisconnect`. A connection can also die without a word, so count the
     seconds without a message, as `examples/websocket/datafeed.ts` does: it waits for 15.
4. **Connect again, after the price has changed.** Your feed calls `onReconnect`, the chart calls `getBars` with
   `limit: 100` and without `before`, "Not live" goes away, and the close is the one that your server has now.
   - There is no such request: `onReconnect` is not called.
   - "Not live" stays, or the close is an old one: the page lacks a bar or comes from a cache, see [Gaps](#gaps).

With `examples/websocket/datafeed.ts` and a small server the legend had a close of 102, then 103, then 103 and
"Not live" while the server was stopped, and 107 after it had started again with that price.

## Gaps

A gap is what the chart has missed, for example while the connection was down.
The chart fills it after `onReconnect`, after a silent pause or a sleep, after three older or
invalid live bars in a row, after a `subscribeBars` that had failed, and when the
first live bar after a load or a reconnect is newer than the loaded ones. When no
live bar has come 1 second after `subscribeBars`, it looks once too: a trade between
your page and your subscription, for example the last one before the close, would
otherwise be missing for as long as nothing else trades. It asks
for the newest 100 bars, which mostly closes the gap, and then for older pages of
1000 until they reach the bars it has. If 20 pages do not reach them, the new
bars replace the old ones, and older history loads again on demand. Until the gap
is filled the chart shows "Not live" and the last price tag is gray. So in a quiet
market each load has that for as long as this one request takes.

[Replay a WebSocket disconnect](https://candlespan.com/examples/websocket-reconnect/) step by step, and see what the
server knows, what the chart asks for and what it has.

**Return the open bar too, closed bars at once, and nothing from a cache.** Then
the chart is live as soon as it has your answer. If the page of 100 bars is empty
or ends before the last loaded bar, the chart asks for one with 1000 at once.
What the newest page lacks then decides what a trader sees:

| Your newest page lacks                                                                | A trader sees                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the last loaded bar                                                                   | "Not live" for 7 seconds, while the chart asks again after 1, 2 and 4 seconds. Then it uses the page as it is, because a price that stands still is worse. The missing bar keeps the state that the chart has seen last, and `onError` gets one `invalid-data`. If a live bar has come since the gap, the chart is live now. If not, your market may have closed at another price during the gap. So the chart stays "Not live" until a live bar comes that is not older than the newest one on the chart, and that can take all night. |
| a live bar that has come since the gap                                                | "Not live" for the same 7 seconds, then a live chart. If the page ends more than one interval before that live bar, bars between them may be missing: `onError` gets one `invalid-data` that says after which time. An interval without a trade looks the same to the chart.                                                                                                                                                                                                                                                            |
| more loaded bars than the last one, or it is empty                                    | "Not live" until a better page comes. This one is `invalid-data` and is retried like a failed call. It does not end history.                                                                                                                                                                                                                                                                                                                                                                                                            |
| newer bars, but ends with the last loaded one, for example because it is from a cache | An old price that looks live until the next live bar comes. The chart cannot tell this page from a current one, so it uses the bars and is live.                                                                                                                                                                                                                                                                                                                                                                                        |

- If `getBars` fails three times during a gap, the live bars are shown without what is missing before them, because a price that stands still is worse. The chart stays "Not live" and asks on. The next good page fills the hole.
- A later page that has the missing bars puts them right: when the chart fills the next gap or loads again. It does not ask for them on its own. The request for the next gap goes back to the hole, or to a loaded bar that the last page lacked, so it can take more pages. A hole among bars that the chart has let go counts again once they are back.
- A history that gets each day only at noon of the next one lacks the last two loaded bars at a reconnect in the morning. That counts as the first row too, if the page for the previous gap already lacked the older one of them.
- If your history still lacks the live bar after the 7 seconds, the chart does not ask again after the next silent pause: it uses the first page that has the last loaded bar, and is live, without another error. The exception is a pause that ends with a bar that opened less than 20 seconds ago by the clock of the device, because your history may just be late then. After `onReconnect` the chart always asks again.

**Who wins, a page or the stream?** The page, because the chart has asked for it after
the last break of the stream. Two things that your stream has said since that break
win over it:

- the bar that the page ends with, because it is still open
- a correction: a bar that you sent after a newer one

A bar that was closed stays closed while its prices and its volume are the same. A live
bar that only repeats the last one you sent with its time is no news, however old it is.
But your history can be behind. So for the newest bar the page wins over a repeat only when it has the later state:
its bar is closed, or has a wider range or more volume, and nothing says the opposite. Otherwise the repeat wins.

If the oldest closed bar that is in both has other prices now, for example after a
split, the fetched bars replace all loaded ones, and older history loads again on demand.

The chart cannot know of these, so it can show an old price for a closed bar although it is live:

- A correction that is only in your history, of a bar older than the fetched ones, also when your stream has lost it while it was down. Call `reload()` after it.
- A correction that your stream has lost without a word, or in a pause that is too short to count as one. Call `onDisconnect` and `onReconnect`.
- After a break, a correction that comes before the newest bar. It looks like the newest bar, so the page wins. Send the newest bar first.
- A page from a cache. It wins over what came before the break, also with older prices.
- A repeated old bar, once the chart has let that bar go and loaded it again. It looks like a correction.
