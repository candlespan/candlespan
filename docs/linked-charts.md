# Linked charts

Several charts on one page can share the symbol, the interval and the crosshair. One of
them is the active one, on which the trader works: it has a frame, and its buttons can
stand in one row above all charts.

```ts
import { createChart, type Datafeed, type Interval } from '@candlespan/core';
import { linked } from '@candlespan/layouts/linked';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';

export function show(boxes: HTMLElement[], header: HTMLElement, datafeed: Datafeed) {
  const link = linked(); // one object, in the modules of every chart
  link.placeRow(header);
  const intervals: Interval[] = ['1m', '5m', '1h', '1D'];
  const charts = boxes.map((box, i) =>
    createChart(box, {
      symbol: 'ACME',
      interval: intervals[i]!,
      datafeed,
      modules: [intervalMenu(), chartSettings(), link],
    }),
  );
  return { charts, link };
}
```

How many charts there are, and how they stand, is up to your page.

## What they share

| Option      | Default |                                                                                                          |
| ----------- | ------- | -------------------------------------------------------------------------------------------------------- |
| `symbol`    | `true`  | A new symbol goes to all charts that share it.                                                           |
| `interval`  | `false` | The same for the interval.                                                                               |
| `crosshair` | `true`  | The time under the pointer is shown in the other charts, and the price too if they have the same symbol. |

A trader changes the three for each chart under "Linked charts" of the
[settings](chart-settings.md), and `chart.modules.linked` has them as every module with
settings: `now`, `from`, `set` and `update`.

- **No page sees two symbols.** `onChange` of each chart is called when all of them have the new one, once.
- What your page changes in `onChange` stays in that chart. Otherwise two charts could keep changing each other for ever.
- A chart that comes in, or that shares more than before, takes what the others have. So a phone can show one chart at a time: destroy one, create the next.
- A chart whose symbol does not have the shared interval says so, and the others stay.
- The crosshair of another chart stands on the first bar that shares time with the bar pointed at. If one of the two charts has bars of a day or longer, the trading day counts: that of the `hours` of the symbol, and without them the date at the exchange. If there is no such bar, there is no line. [Match a five-second candle to a minute](https://candlespan.com/examples/several-charts/).

## The active chart

It is the first one until somebody works on another one: with a press, an input, or a key
that did something there. A pointer or the Tab key that only passes changes nothing.

| Of `linked()`               |                                                                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `activeChart`               | The [state](options.md#state) of the active chart, for your header and your ticket. Null: there is no chart.                              |
| `watch(listener)`           | Calls it now, and when another chart is the active one or its state changes. Returns the end of it.                                       |
| `set({ symbol, interval })` | For your watchlist. As if the trader had chosen it in the active chart.                                                                   |
| `placeRow(element)`         | The buttons of the active chart stand in this element, at any time. Null: every chart has its own row again. It fits as a `ref` of React. |

An order belongs to one symbol, so let the ticket read `link.activeChart?.symbol` in `watch`.
Each chart also has `isActive` and `activate()` in `chart.modules.linked`. `activate` makes it the active one.

The row takes the colors of its chart along. The element should be as wide as the charts:
the buttons fold by its width, with [`more`](more.md) into a list.
