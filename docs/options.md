# Options and state

## Options

`symbol`, `interval` and `datafeed` are required.

| Option                                                                                                   | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `symbol`                                                                                                 | Passed to `resolveSymbol`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `interval`                                                                                               | A whole number from 1 and a unit: `s`, `m`, `h`, `D`, `W`, `M`. Case matters: `1m` is a minute, `1M` is a month. A text from a URL or a storage can be anything, and a wrong one throws, so look it up in a list of your own: `const all = ['1m', '1h', '1D'] as const` and `all.find((each) => each === saved) ?? '1h'`.                                                                                                                                                                        |
| `datafeed`                                                                                               | [Your data](datafeed.md).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `timezone`                                                                                               | IANA name for the time axis. Default: the symbol's.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `fixed`                                                                                                  | What traders cannot change: names such as `'volume.height'`, see [below](#change-them-later). Default: nothing.                                                                                                                                                                                                                                                                                                                                                                                  |
| `barWidth`                                                                                               | The zoom of the last time, as [`state.barWidth`](#state) had it. Read once, at the start, over `view.barWidth`, and cut to the limits of `view`. What is no number does not count.                                                                                                                                                                                                                                                                                                               |
| `saved`                                                                                                  | What a trader has set the last time, as `onSave` or `chart.saved` gave it, see [What a trader has set](#what-a-trader-has-set). Read once, at the start.                                                                                                                                                                                                                                                                                                                                         |
| `onSave`                                                                                                 | `(saved, before) => void`, see [What a trader has set](#what-a-trader-has-set).                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `onError`                                                                                                | `(error) => void`, see [Errors](#errors). Default: `console.error`. Never called before `createChart` has returned.                                                                                                                                                                                                                                                                                                                                                                              |
| `onChange`                                                                                               | `(state: ChartState) => void`, see [State](#state).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `onReadout`                                                                                              | `(readout: Readout \| null) => void`, see [What the chart shows](#what-the-chart-shows).                                                                                                                                                                                                                                                                                                                                                                                                         |
| `modules`                                                                                                | What the chart has besides candles: its [theme and language](theme-and-language.md), [volume](volume.md), [volume by price](volume-studies.md), [indicators](indicators.md), a [quote](quote.md), an [interval menu](interval-menu.md), a [symbol search](symbol-search.md), [buttons](custom-button.md), [panels and dialogs of yours](custom-panel-and-dialog.md), a [menu with a right click](context-menu.md), and [your own modules](modules.md). See also [Use modules](using-modules.md). |
| `candles`, `grid`, `crosshair`, `lastPrice`, `legend`, `priceAxis`, `timeAxis`, `view`, `input`, `panes` | What the chart shows and what it reacts to, see [Look and input](#look-and-input).                                                                                                                                                                                                                                                                                                                                                                                                               |

A function in the options of a chart or of a module is called on its own, so
`this` in it is not the object that you took it from. For a method of a class
write `onChange: (state) => this.save(state)`.

## Change them later

`chart.update` takes any of these options. A value equal to the current one does
nothing; `datafeed` and `modules` are compared by identity. `symbol`, `interval`
and `datafeed` changed in one call cause one load. `timezone`, another theme or
language in `modules`, and everything under [Look and input](#look-and-input)
only repaint. `undefined` puts an optional setting back to its default.

A module can [lay something over](modules.md#over-the-options-of-the-chart) `grid`,
`legend` and `timezone`, for example what a trader wants. That stays, whatever
`update` gets, until the module takes it back. While the clock is another one than
yours, the legend names it.

`fixed: ['volume.height']` takes a [setting of a module](modules.md#settings-of-a-trader)
from the trader: the value of the page counts, and `set` throws. Nothing that a trader
has set before is lost, it counts again when the name goes from the list. A name that
its module does not have reaches `onError`. With `'indicators.active'` the menu and the
buttons of the indicators go too.

`saved` and `barWidth` throw in `update`: later they are `chart.open(saved)` and `view.barWidth`.

A new `datafeed` on its own, and `reload()`, load behind the picture: the old
bars stay, marked "Not live", until the new ones are there. Until then the
state for `onChange` is `'ready'`, not `live`, with the old `info`. Then
everything is replaced at once. If a call to the datafeed fails after `reload()`,
the old bars stay and the chart [asks again](datafeed.md#rules). If one fails after a new `datafeed`,
or the symbol has no such interval any more, the chart shows the error and no old bars. A new `symbol` or `interval` clears the chart at once.

The zoom stays, and so does the place of a trader who has scrolled back. If the
last bar is in view, the first page is enough. Otherwise the chart asks for
older pages until they reach back to the oldest bar in view, and to the bars
before it that an indicator needs, and replaces the bars then. It waits for at
most eight older pages and at most 3 seconds after the first page, and not for a
page that fails. Another reload meanwhile does not start the 3 seconds again: an
old price must not stay on the screen because history is slow. If the time at the
right edge of the view is still missing then, the view goes to the last bar. A
price range set by hand is dropped if no visible new bar shows in it, for example
after a split.

## What a trader has set

`chart.saved` has all that the trader has set in the
[settings of the modules](modules.md#settings-of-a-trader), as plain JSON, also of
modules that still load, have failed, or are not in the list. It is the same object
until something changes. `onSave` gets it after a change, and the next chart gets it
back as `saved`. [Save what a trader sets](saving.md) has a page that does it, for a
browser and for a server.

- `onSave` is called after every change by the trader, also for each key that is typed and each step of a slider, not for `saved`, `chart.open()` or what your page sets.
- `before` is the text that the change was made from: that of the start, of the last `open`, or of the last call that did not throw. Changes of two tabs can be put together with it.
- If `onSave` throws, for example because the storage is full, `onError` gets `save-failed`, and the next call has this change too. `destroy` tries once more.
- `chart.open(saved)` puts another text in the place of all that was set. Only modules whose values differ change.
- A stored value that is not valid is left out, and the rest is used. The chart takes the value of your page for it, `onError` gets the reason, and the stored text is not changed.
- The symbol, the interval and the zoom are not part of it: take those from [`onChange`](#state), as a `LastView`.

## State

`onChange` gets the whole state: `symbol`, `info` (the `SymbolInfo`, `null`
while loading), `interval`, `timezone` (of the clock that the chart writes times on, `null` while nobody knows it), `status` (`'loading'`, `'ready'`, `'empty'` or
`'failed'`), `message` (the text on the chart while `status` is `'failed'`,
otherwise `null`), `live`, `theme`, `language`, `chartType`, `scale`, `priceLabels` and `barWidth`. It is called
after every change of this state, but not for what `createChart` itself does. It is
not called for prices: those come through
[`onReadout`](#what-the-chart-shows). `info`, `theme` and
`language` stay the same objects until their content changes, also over a
`reload()`.

`live` is `true` while the last price is up to date as far as the chart knows. So
it is `true` while the market is closed and while the chart is hidden too. It does
not say that the market is open.

`chartType` is what stands in the place of the candles: `'candles'`, or the `id`
of the type that a [module](modules.md#in-the-place-of-the-candles) has set.
`scale` is that of the prices, `'linear'` or `'logarithmic'`. It can differ from
what a [module](modules.md#the-price-scale) has chosen: with a price at or below
0 in view the axis is linear. `priceLabels` is what that axis writes, `'price'`,
`'percent'` or `'index'`. It can differ from what was chosen too: it is `'price'` while the close
from which it counts is at or below 0, and while a picked day loads. All three are what is drawn, so `onChange` hears of
another one after the frame that shows it. While no bar is drawn, for example in
a symbol that loads, they are what is chosen.

`barWidth` is the zoom, in CSS pixels per bar. `onChange` hears of it once, 300 ms
after the last zoom. Prices and dragging do not change it. Store it beside the symbol
and the interval, and give all three to the next chart.

`chart.state` is this state at any time: `'loading'` right after `createChart`,
and the last one after `destroy()`. Without WebGL2 `status` is `'failed'` from the start,
and everything else follows `update` and is told as in any other chart.

`status` and `live` are about the data: a frame that cannot be drawn
(`render-failed`) does not change them.

## What the chart shows

For prices in a strip of your own, `onReadout` gets the bar that the chart reads: the
one under the crosshair, or the last one.

```ts
import { createChart, type Datafeed, type Readout } from '@candlespan/core';

export function showWithStrip(container: HTMLElement, datafeed: Datafeed) {
  const strip = document.createElement('p');
  container.before(strip);
  return createChart(container, {
    symbol: 'BTCUSDT',
    interval: '1m',
    datafeed,
    onReadout(readout: Readout | null) {
      if (!readout) return void (strip.textContent = '');
      const { symbol, time, prices, last, live, notices } = readout;
      const texts = [symbol, time, `Close ${prices.close}`, `Last ${last.text}`, live ? '' : 'Not live', ...notices];
      strip.textContent = texts.filter(Boolean).join(' · ');
    },
  });
}
```

With `legend: false` the chart itself does not say these prices any more.

| `Readout`            |                                                                                                                                                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `symbol`, `interval` | Of the bars that are shown.                                                                                                                                                                                               |
| `bar`, `time`        | The bar that is read, and its date, time and zone as in the legend.                                                                                                                                                       |
| `selected`           | `false`: it is the last bar.                                                                                                                                                                                              |
| `direction`          | `'up'`, `'down'` or `'flat'`, its close against its open.                                                                                                                                                                 |
| `prices`             | `open`, `high`, `low` and `close` as texts, written as on the chart.                                                                                                                                                      |
| `last`               | The close of the last bar: `price`, `text`, and the `time` when that bar opens. It is no price to deal at.                                                                                                                |
| `live`               | `false`: say so next to the prices.                                                                                                                                                                                       |
| `notices`            | What the prices mean and what is missing, such as "Heikin-Ashi" or "volume: error". Show all of them.                                                                                                                     |
| `rows`               | Values of modules at this bar, each with `key`, `pane`, `label` and `values`, which have a `text` and a `color`. The `key` is unique in the chart, also with the same indicator twice, and stays when rows change places. |

- It comes at most once per frame, and only when something in it is different.
- `null` means that nothing is shown: another symbol loads, there are no bars, the chart cannot be drawn or has no size. After `update({ symbol })` it has come before `update` returns, so your strip never has a price of the symbol before. A new chart begins with `null` too, in its first frame.
- `live` turns `false` at once, without waiting for a frame.
- Do not let screen readers read a strip that ticks: no `aria-live` on it. The chart itself says the bar that is picked with the keyboard.
- If it throws, the error goes to the console, and the chart goes on.

## Errors

`createChart` throws:

- A `TypeError` without an element to put the chart in, or without an object of options.
- A `TypeError` if `symbol`, `interval` or `datafeed` is left out, if `symbol` or `interval` is empty or not a string, or if `datafeed` lacks `resolveSymbol`, `getBars` or `subscribeBars`.
- A `TypeError` if `onError`, `onChange`, `onSave` or `onReadout` is not a function.
- A `TypeError` for a name that is no option, also in a group: `Unknown option "grid.vertcal"`.
- A `RangeError` for an `interval` of another form, such as `1d` or `1.5h`, or an unknown `timezone`.
- A `TypeError` or `RangeError` for a bad list of `modules` or a bad value under [Look and input](#look-and-input), such as one out of its range.

`update` throws the same errors for what you pass to it, `undefined` for a
required option and for `saved` and `barWidth` too, and then changes nothing, also without WebGL2. These do not
reach `onError`.

What a trader sees with each, and what to do about it, is in
[What you see, and what to do](datafeed.md#what-you-see-and-what-to-do).

`error.code` is one of these. Later versions can add codes, so keep a `default` in
a `switch`.

| Code                   | Meaning                                                                                                                                                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `datafeed`             | A datafeed call threw, rejected, or did not answer within 60 seconds.                                                                                                                                                                                                                                             |
| `invalid-data`         | Bars or symbol info failed the [checks](datafeed.md#rules), the newest page of history [ends too early](datafeed.md#gaps), or live bars keep being rejected. Or `saved` has something that is no object, and the chart goes on without that. While there are no bars the chart says "The data could not be read". |
| `interval-unavailable` | The symbol does not list this interval. The message has those that it lists.                                                                                                                                                                                                                                      |
| `webgl-unavailable`    | The browser has no WebGL2. The chart shows a message.                                                                                                                                                                                                                                                             |
| `render-failed`        | A frame could not be drawn, for example because the browser lost the WebGL context or a `format` of yours threw. The chart is cleared, so no old price stays on screen, and is drawn again once that works, which is not reported.                                                                                |
| `module-failed`        | A module threw or could not be loaded. It is gone, and the chart goes on without it. The legend says so as long as the module is in the list.                                                                                                                                                                     |
| `module-error`         | A module reported a problem and goes on, for example a failed symbol search or an indicator that threw.                                                                                                                                                                                                           |
| `save-failed`          | `onSave` threw, so the last change of the trader is not stored.                                                                                                                                                                                                                                                   |

[When one fails](using-modules.md#when-one-fails) has more about errors of modules.

What belongs to your page and to no chart has an `onError` of its own: `layoutStore`
and `indicatorSets`. It gets the same `ChartError`, always a `module-error`, with `module`
as `'layouts'` or `'indicators'` and what your function threw in `cause`.
`scripts` has one too, with `'scripts'`.
So one function does for all of them:

```ts
import type { ChartError } from '@candlespan/core';

export function onError({ code, module, message, cause }: ChartError) {
  console.error(module ?? 'chart', code, message, cause);
}
```

## Look and input

```ts
import { createChart, type Datafeed } from '@candlespan/core';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  const priceAxis = { format: (price: number) => euros.format(price) };
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    grid: { vertical: false },
    legend: { modules: false },
    priceAxis,
  });

  chart.update({ grid: false, view: { barWidth: 12 } }); // one repaint, nothing is loaded
  chart.update({ grid: undefined }); // the default again
}
```

Every group and every value in it is optional. Sizes are CSS pixels.

| Group       | Value                        | Default   | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ---------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `candles`   | `width`                      | 0.7       | Width of a body as a share of the bar, 0.1 to 1. Columns of the volume and of indicators follow it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
|             | `wicks`                      | `true`    | High and low. Without them they still count for the price range.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
|             | `hollow`                     | `true`    | A close above the open is an outline, so color is not the only sign. A body with no room for a hole is filled. `false` fills all of them.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `grid`      | `horizontal`                 | `true`    | The lines behind the candles at the prices of the axis, in all panes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
|             | `vertical`                   | `false`   | The same at the times of the axis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `crosshair` | `vertical`, `horizontal`     | `true`    | The two lines.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
|             | `labels`                     | `true`    | Price and time at the pointer, on the axes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `lastPrice` | `line`                       | `'short'` | `'short'` goes from the last bar to the axis, and is there only while that bar is. `'full'` goes through the whole plot, `false` is none. It lies below all lines of modules, so it never covers an order.                                                                                                                                                                                                                                                                                                                                                                               |
|             | `color`                      | `'text'`  | Of the line and the label. `'text'` says "now", `'direction'` has the up or down color of the last candle. Both are gray while the prices are not live.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|             | `label`                      | `true`    | The price on the axis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `legend`    | `symbol`                     | `true`    | Symbol and interval.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
|             | `time`                       | `true`    | Which bar the prices are of, "Latest" or "Selected", its time, and a sign for up or down.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
|             | `prices`                     | `true`    | Open, high, low and close of that bar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
|             | `modules`                    | `true`    | The rows of indicators, volume and your own modules.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
|             | `background`                 | 0         | Opacity of a background behind the texts, 0 to 1, in the background color of the theme. Without one they stand on the chart with a soft edge, and only the rows of the other panes have one of 0.8.                                                                                                                                                                                                                                                                                                                                                                                      |
| `priceAxis` | `margin`                     | 0.1       | Free room above and below the visible prices, as a share of their span, 0 to 1. Only for the pane with the candles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
|             | `minWidth`                   | 56        | The axis gets wider if a label needs it, 0 to 10000. While the last price has a label, there is also room for a price a tenth above the highest one, so that the chart does not move when 99.99 becomes 100.00. Not with a `format` of your own: then give a `minWidth` that has room for your longest price.                                                                                                                                                                                                                                                                            |
|             | `format`                     |           | `(price: number) => string` for every price: axis, legend, labels, and the name for screen readers. `price` is rounded to the decimals of `tickSize`, and is never `-0`. While no symbol is loaded a module can ask for a text too, and then `price` is not rounded. The axis has fewer labels where two in a row would be the same text. A pane of an indicator keeps its own numbers. Default: as many decimals as `tickSize` has, written as in the language of the chart. To write a price next to the chart in the same way, give a function of your own and use it in both places. |
| `timeAxis`  | `format`                     |           | `(time: number, kind: 'tick' \| 'crosshair') => string`, for the axis and for one bar: at the crosshair and in the legend. `time` is the one of the bar, or of a place after the last bar if a module such as the drawings shows dates there, in Unix milliseconds UTC: apply your time zone yourself, and `timeZone: 'UTC'` for bars of a day and longer. Default: by `interval`, `timezone` and the language of the chart.                                                                                                                                                             |
| `view`      | `barWidth`                   | 8         | Width of a bar at the start, between the next two. Another one in `update` zooms the chart at once.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
|             | `minBarWidth`, `maxBarWidth` | 0.5, 100  | How far a user can zoom, 0.01 to 10000.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
|             | `maxBars`                    | 50000     | How many bars stay loaded while the newest one is in view, 1000 or more. When there are a tenth more, the oldest ones go, and load again when they are needed. All of them stay with `false`, once the chart has the first bar of the history, and as long as something on the chart needs one of them: a drawing, an alert, the start of an anchored VWAP, or an indicator that adds up all bars, such as OBV.                                                                                                                                                                          |
|             | `rightBars`                  | 5         | Empty bars at the right edge, 0 to 10000. In `update` it counts from the next `End` key, symbol or interval on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `input`     | `drag`                       | `true`    | Moves the chart with mouse, pen or one finger.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
|             | `wheel`                      | `true`    | Zooms, and sideways moves the chart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
|             | `pinch`                      | `true`    | Zooms with two fingers, on a touch screen or a trackpad, and with Ctrl and the wheel.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
|             | `keyboard`                   | `true`    | All [keys](#controls) of the chart, and those that modules take there. Buttons in the chart keep theirs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
|             | `priceAxis`                  | `true`    | Drag, wheel and double-click on the price axis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `panes`     | `height`                     | 0.2       | Height of one pane below the candles, as a share of the chart without the time axis, 0.01 to 0.9.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
|             | `maxHeight`                  | 0.5       | Of all these panes together, 0.01 to 0.9.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

- `false` in place of a group turns off all of it: `grid: false`, `priceAxis: false`. An axis that is off takes no room, and the labels on it are gone with it. `candles`, `view` and `panes` cannot be off.
- `crosshair: false` also gives the normal cursor, and the legend stays on the last bar. `input: false` does not change the crosshair: looking at a price is no input.
- `input: false` also turns off what modules let a trader press and drag on the chart, and ends the tool of a module that has [taken every press](modules.md#take-every-press-for-a-while). `input: { drag: false }` does not.
- What `input` turns off stays with your page: with `wheel: false` the wheel over the chart scrolls it.
- "Not live" and messages about modules, such as `volume: error`, are shown in any case, also with `legend: false`. A trader has to know that a price is old. An indicator that failed keeps its row then too, but a row of an indicator or of a module needs room in its pane: in a very low chart it is hidden like any other.
- `update` replaces a group as a whole: after `update({ grid: { vertical: false } })` the horizontal lines have their default. A group is compared by its content, so a new object with the same values does nothing. Only functions are compared by identity: keep a `format` in a variable, or every `update` with it draws the chart again.
- The zoom and the place of a user stay in every `update`, except for another `barWidth` and for a limit that does not allow the zoom any more. Prices that the user has scaled fit the candles again once the user could not undo it any more: with `priceAxis: false`, `input: false` or `priceAxis: false` in `input`.
- A `format` that throws is a `render-failed`: the chart is empty as long as it does. A module that asks for a price outside of a frame gets it in the usual format in the meantime. Do not change the chart from inside of one.
- The rows of modules in the main pane share one line below the prices, so eight indicators cover no more of the chart than one. What does not fit is behind the button at its end, `+3`. In a main pane lower than 110 px all of them are. A press opens a list with every row, its value and its buttons. Messages and rows with `always: true` have lines of their own.
- The prices leave room for the legend above them, unless the chart is lower than 220 px. Once a user has moved or scaled the chart, candles can get under it. Then the legend fades while the pointer is on the chart: to 60 %, and to 15 % while the pointer is on the legend itself. It does not with more contrast or forced colors. "Not live", messages, notes and rows with `always: true` never fade.
- On a narrow chart the prices have a line of their own, the time is shorter or left out, and `O`, `H`, `L` and `C` stand for the words.
- On a chart that is too narrow for a price the legend has none, and "Not live" may cover labels of an axis. A price is never cut: it is whole, or it is not there.

## Controls

Drag to pan. Use the wheel or pinch to zoom. Drag the price axis to scale it and
double-click it to reset. [`input`](#look-and-input) turns each of these off, and
the keys too. They work while the chart has the focus:

| Key                      |                                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Left, Right              | Pan.                                                                                                                                       |
| Shift with Left or Right | Moves the crosshair by one bar, and the legend shows the values of that bar. It begins at the last bar in sight, and the chart follows it. |
| `+`, `-`                 | Zoom.                                                                                                                                      |
| `0`                      | Fits the prices again after the price axis was scaled.                                                                                     |
| End                      | Jumps to the latest bar.                                                                                                                   |
| Escape                   | Ends what is selected on the chart, if a module has something to select. Else it hides the crosshair.                                      |

A tap on a touch screen shows or hides the crosshair, which has an option of its
own. Vertical swipes scroll your page.

## Accessibility

- **Tab** goes through what modules put above the chart, such as the symbol search, then to the chart itself, to the buttons in it, to what stands beside or below it, and to the dock.
- **Keys:** those of the chart are [above](#controls). Menus and forms of the modules open with Enter, and Escape closes them and gives the focus back. The [symbol search](symbol-search.md) has a list of its keys.
- **A screen reader** hears the chart as a group with the name `BTCUSDT, 1h, 65,717.76`, and "Not live" when the price is old. It also hears the time and the prices of a bar that is picked with Shift and an arrow key. While the chart has the focus a new price does not change the name, or it would be read out all the time. So the name says then of what time its price is, by the clock of the trader's computer: `BTCUSDT, 1h, 65,717.76 at 10:00:07`. Messages in the place of the chart, "Not live" and modules that fail are said when they appear.
- **Contrast** follows your [theme](theme-and-language.md), also for a system that asks for more of it. Popups open without an animation if the system asks for less motion.
- **Limits:** the candles are a picture. What the crosshair shows stands in the legend as text, but is not said while it moves. A name or a description of your own goes on an element around the chart, for example `<section aria-label="Price of gold">`. Whoever needs the numbers is served best by a table in your page.

## In another window

A chart can stand in a window that your page has opened with `window.open`, from
the start or moved there later. It draws in the frames of that window, so prices
go on while your page is hidden or minimized, and it follows the size and the
density there.

Menus, the symbol search, a panel beside the chart and dragging what a module
draws are not ready for that yet: they listen in the window that has loaded the
library. A press next to an open menu does not close it, and Escape does not
take back a drag. If traders need these in the other window, open a page there
that loads the library itself.
