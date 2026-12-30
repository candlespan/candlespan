# Volume by price

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { volumeStudies } from '@candlespan/indicators/volume-studies';

export function show(container: HTMLElement, datafeed: Datafeed) {
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [volumeStudies()] });
}
```

A volume profile lies behind the candles: how much was traded at which price. It needs the `volume` of your bars and
nothing else. There are:

| `id`           | What a trader reads        |                                                                                                                                                                 |
| -------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `visible`      | Volume profile             | Of the bars in view. It changes when the trader scrolls or zooms. On the chart from the beginning.                                                              |
| `sessions`     | Session volume profile     | One of each trading day, for intervals below a day. A day begins as the [`hours`](datafeed.md) of the symbol say, and at midnight of the exchange without them. |
| `fixed`        | Fixed range volume profile | Of the bars from one to another that the trader picks.                                                                                                          |
| `anchoredVwap` | Anchored VWAP              | The volume weighted average price from a bar on that the trader picks.                                                                                          |

The row with the most volume is the point of control ("POC"), and around it
lies the value area ("VA") with 70 % of the volume. A row can have several prices, and then the legend gives both ends of it:
"POC 10.00 to 10.04". A day whose opening is not loaded yet has no profile, and the row says so when you point at it. Days
that are narrower than 4 pixels are not drawn.

An anchored VWAP counts each bar with its volume at the middle of its high, low and close.

The last two belong to bars that the trader picks: with a click, a tap or the arrow keys and Enter. What comes of it is
seen before it is set. For a range that is the first bar and then the last, or one drag with the mouse. A press on the line
of a VWAP, or on the one above a range, selects it. Then its ends can be moved, and Delete removes it. "Pick again" in its
row starts from the beginning. "Undo" takes the last move or removal back.

What was picked belongs to its symbol. It is shown on every interval that has bars with the same opening times. On the others its row
says on which interval it was drawn. If one of its bars is gone, for example after a correction, there are no numbers: the row
names that bar and offers to pick again. A bar without a `volume` ends the line of a VWAP, because nobody knows how it would go on.

With [`indicators()`](indicators.md) on the same chart a trader finds the profile in its menu, under "Volume". Without it
there is a button. The order of the two modules does not matter, and one of them can load later.

**The numbers are estimates.** Nobody can see in a candle at which of its prices most was traded, so its volume is
spread evenly over them. The legend says "estimated", unless [you know more](#if-you-know-more). They are for looking, and no order should follow from them alone.
Without the [legend](options.md) nobody reads a number or that word. If your page writes them somewhere else, say it there:
they are estimates while `byPrice` is less than `bars`.

If some bars have no `volume`, the profile has what is known, and the legend says "volume of 90 of 100 bars" in place of
the point and the area.

| Option      | Default            |                                                                                                             |
| ----------- | ------------------ | ----------------------------------------------------------------------------------------------------------- |
| `initial`   | the volume profile | What a trader sees who has never changed anything. A list like `[{ id: 'visible', inputs: { rows: 24 } }]`. |
| `available` | all                | What a trader can add.                                                                                      |
| `controls`  | `true`             | Whether there is a menu, and buttons in the legend. What was picked can be moved in any case.               |
| `defaults`  |                    | What new profiles look like, with the inputs below.                                                         |
| `vwap`      |                    | What new anchored VWAPs look like: `{ color: '#d9468f', lineWidth: 2 }`.                                    |
| `source`    |                    | What you know about the inside of a bar, see [below](#if-you-know-more).                                    |

A profile has these inputs:

| Input   | Default                                            |                                                                                                             |
| ------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `rows`  | 48                                                 | At most so many, 2 to 200. Each has as many whole ticks as the others, only the highest one can have fewer. |
| `area`  | 70                                                 | How much of the volume is in the value area, in percent.                                                    |
| `side`  | `'right'`, and `'left'` for `sessions` and `fixed` | Where the rows begin.                                                                                       |
| `width` | 25                                                 | Of the longest row, in percent of the room of its bars, 5 to 50. Never more than 160 pixels.                |
| `lines` | `true`                                             | The lines at the point of control and at the edges of the value area.                                       |
| `color` | `'#8189a0'`                                        | Like `'#8189a0'`.                                                                                           |

What a trader changes is stored with the [settings of the chart](saving.md).

An anchored VWAP that your page adds has a `from`, when its first bar opened, in milliseconds since 1970:
`add({ id: 'anchoredVwap', from: Date.UTC(2026, 0, 5, 14, 30) })`. A fixed range has a `to` as well, when its last bar
opened. In `initial` they are there for every symbol unless they have a `symbolId`. One that you add belongs to the symbol of the chart, also while that is still loading.

## If you know more

A server that has the trades can say at which prices each bar was traded. Then the profile is no estimate any more, for
those bars that it knows:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { volumeStudies, type VolumeSource } from '@candlespan/indicators/volume-studies';

const source: VolumeSource = {
  async getVolume(request, signal) {
    const reply = await fetch('/market/volume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!reply.ok) throw new Error(`The server says ${reply.status}`);
    return reply.json();
  },
};

export function show(container: HTMLElement, datafeed: Datafeed) {
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [volumeStudies({ source })] });
}
```

The request has the `symbolId`, the `interval` and up to 500 `times` at which bars opened. The answer is a list, and each
entry is one of these:

```json
[
  {
    "time": 1767605400000,
    "prices": [
      { "price": 100.25, "volume": 40 },
      { "price": 100.5, "volume": 15 }
    ]
  },
  { "time": 1767605460000, "bars": [{ "low": 100.25, "high": 100.5, "volume": 30 }] }
]
```

- `prices` is what was traded at each price. `bars` are smaller bars inside of this one, which make the estimate better.
  An entry has one of the two.
- An entry has all of its bar: the sum has to be the volume of the bar, and no price lies outside of it. One that does not
  fit is not used, and neither are two for the same bar. `onError` of the chart hears why, once for a symbol.
- Leave out what you do not know. Those bars stay estimated, and so do all of them until you have answered, or if you fail.
- The chart asks when it has rested for 150 ms, for the bars that a profile needs and the newest first: at most two requests
  at a time, and 5,000 bars for each profile. It never asks for the bar that is still open.
- What you left out it asks for again after a minute. If you will never know a bar, answer with an empty list for it.
- It keeps 100,000 prices. What has no room stays an estimate, so send one entry for each price and not one for each trade.

## From your code

`chart.modules.volumeStudies` has:

|                                                                   |                                                                                                                                                                                   |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `active`                                                          | What is on the chart. Each has a `key` that stays the same.                                                                                                                       |
| `watch(listener)`                                                 | Calls it now and after every change of `active`. Returns the end of it.                                                                                                           |
| `add(study)`, `change(item, changes)`, `remove(item)`             | For the trader, as the menu and the settings do. On another interval than that on which a range was picked `change` takes both `from` and `to`, unless the range is on the chart. |
| `use('fixed')`, `use('anchoredVwap')`, `use(null)`, `now.picking` | For a button of yours: the trader picks the bars of a new one, or does not any more.                                                                                              |
| `undo()`                                                          | Takes the last removal back, or the last change of where one begins or ends.                                                                                                      |
| `valuesOf(item)`, `watchValues(item, listener)`                   | What the chart shows: the rows, the point and the area of each profile, or the value of the anchored VWAP at the newest bar, and whether that bar is still `open`.                |
| `update(options)`                                                 | For the page: `available`, `controls`, `defaults`, `vwap` and `source`.                                                                                                           |

A hidden chart draws nothing, so it has no new values either.
