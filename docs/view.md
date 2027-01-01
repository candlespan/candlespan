# The view, by code

Your page reads which part of the chart is in sight, changes it, and hears of each
change. The module shows nothing itself.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { view } from '@candlespan/core/view';

export function show(container: HTMLElement, datafeed: Datafeed, label: HTMLElement) {
  const chart = createChart(container, { symbol: 'DEMO', interval: '1D', datafeed, modules: [view()] });
  const { times } = chart.modules.view!;
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  times.watch((now) => (label.textContent = now ? `${day(now.from)} to ${day(now.to)}` : ''));
  void times.set({ from: '2026-01-01' });
  return chart;
}
```

Each part has the same words:

- **`now`** is what the last frame has drawn, frozen. All parts are of the same frame. `null` while there is no picture, such as right after another symbol was chosen, so no old value stands next to a new name.
- **`set(…)`** changes it, the times and the prices. What `now` gives fits into it, so your page can keep a view and bring it back. A typo or a value that makes no sense throws.
- **`watch(listener)`** calls the listener at once, and then after a frame that differs, whoever has changed it. That is at most once per frame, and never while the chart is hidden. It returns what ends it. What the listener throws goes to `onError`.

If you keep a part after the module has left the chart, `now` stays as it was last, `prices.set` and `watch` do nothing, and
`times.set` answers false.

It has one option, `onPress`, and `chart.modules.view.update({ onPress })` sets another one:
see [A press on the chart](#a-press-on-the-chart).

## Times

| `chart.modules.view.times`     |                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `now`                          | `{ from, to, rightBars }`: the times of the first and the last bar between the edges of the plot, in Unix milliseconds, and how many places are empty after the newest bar.     |
| `set({ from, to, rightBars })` | Shows these times from edge to edge. `from` and `to` are a day like `'2026-03-12'`, as the exchange counts it, or a time in Unix milliseconds. A day in `to` counts to its end. |
| `watch(listener)`              |                                                                                                                                                                                 |

- **Without `to`** the range goes to the newest bar and follows new ones, with as many empty places as [`view.rightBars`](options.md#look-and-input) says, or `rightBars` here.
- **Older bars** are loaded for it, up to 50 pages, as `goTo` of [`navigation`](navigation.md) does it, with the same texts on the chart.
- The promise is true once the range is seen. It is false if not all of it is there: the bars begin later, or the zoom does not go so far. Then the chart shows as much as it can. It is false too if somebody moves the chart meanwhile, and then the chart stays with them.
- While the `status` of the chart is `failed` the promise is false at once. The chart tries again by itself after most failures, and shows the range once it has prices.
- A few bars take the middle of the plot and not all of it, where `view.maxBarWidth` is reached.

These are the times of one chart. To show the time under the pointer in others too, [link crosshairs across timeframes](https://candlespan.com/examples/several-charts/).

## Prices

| `chart.modules.view.prices` |                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `now`                       | `{ low, high, isAuto }`: the ends of the price axis of the candles, and whether they fit the bars in the plot. |
| `set({ low, high })`        | Fixes the axis there.                                                                                          |
| `set({ isAuto })`           | `true`: the prices fit the bars again. `false`: the axis stays where it is now.                                |
| `watch(listener)`           | Also when a trader scales the axis.                                                                            |

- **A fixed range** stays until a trader or your page changes it, or another symbol or interval is chosen. New prices can leave the picture then, so give a trader a way back: a double click on the axis does it, and a button of yours with `isAuto: true`.
- With `priceAxis: false` or `input: { priceAxis: false }` a trader cannot move the prices. Your page still can.
- On a [logarithm](scales.md) 0 and below have no place. A range with one of them fits the bars there.
- The prices are those of the symbol, also where the axis shows percent.

## The loaded bars

| `chart.modules.view.bars` |                                                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `now`                     | `{ symbol, interval, bars, complete }`: every bar that the chart has loaded, from the oldest to the newest, also those out of sight. `complete`: there are no older ones. |
| `watch(listener)`         | `listener(now, changedFrom)`. `changedFrom` is the first bar that is another one than at the call before.                                                                 |

A new price changes the last bar alone. Then `changedFrom` is its
place, and a table of a thousand rows has to write only one of them:

```ts
import type { LoadedBars, ViewApi } from '@candlespan/core/view';

export const fill = (table: HTMLTableSectionElement, { bars }: ViewApi) =>
  bars.watch((now: LoadedBars | null, changedFrom) => {
    const closes = now?.bars ?? [];
    while (table.rows.length > closes.length) table.deleteRow(-1);
    for (let i = changedFrom; i < closes.length; i++)
      (table.rows[i] ?? table.insertRow()).textContent = String(closes[i]!.close);
  });
```

- `changedFrom` is 0 in the first call, for another symbol or interval, and when older bars have come: then every bar has another place. It is the same when the oldest bars go, above [`view.maxBars`](options.md#look-and-input), and then the list is shorter.
- The bars are frozen and those of the chart, so reading them copies nothing. They end with the newest price that was drawn.
- The chart loads older bars only when it needs them. `times.set({ from })` makes it.

## A press on the chart

`view({ onPress })` calls your function for a click or a tap, for example to offer an
order at that price:

```ts
import { view, type ChartPress } from '@candlespan/core/view';

export const withOrders = (openTicket: (price: number, x: number, y: number) => void) =>
  view({
    onPress({ price, clientX, clientY }: ChartPress) {
      if (price !== null) openTicket(price, clientX, clientY);
    },
  });
```

| `ChartPress`         |                                                                                                                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `time`               | When the pressed bar begins, in Unix milliseconds. Right of the newest bar it goes on as in a usual week, and then `approximate` is true, because nobody has told the chart of holidays. `null` before the first bar. |
| `price`              | The price at that height, on a tick of the symbol. `null` in a pane below the candles, whose values are no prices.                                                                                                    |
| `bar`                | The bar with its prices, `null` where there is none.                                                                                                                                                                  |
| `pane`               | 0: that of the candles, then those below from the top down.                                                                                                                                                           |
| `clientX`, `clientY` | The place in the window, as in an event of the browser.                                                                                                                                                               |
| `touch`              | With a finger.                                                                                                                                                                                                        |

- **It comes last.** A drag is no press. What a drawing, a label or a button takes never reaches your page, and neither does a press while a trader draws. The axes and the right button do not count either: for the latter there is the [context menu](context-menu.md).
- A tap also shows the crosshair, and a second one hides it.
- With `input: false` there are no presses.
