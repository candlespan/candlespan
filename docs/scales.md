# Price scale

Lets a trader put the prices on a logarithmic scale, and see them in percent or as an
index that begins at 100, counted from the first visible bar or from a day.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { priceScale } from '@candlespan/chart-types/scales';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [priceScale()] });
  chart.modules.priceScale?.use({ scale: 'logarithmic', labels: 'percent', since: '2026-03-12' });
}
```

A button above the chart says what the axis is now, `Linear`, `Log`, `%`,
`Log %` or `Index`, and opens a list of what can be chosen. It works with a mouse, with
touch and with the keyboard, in the colors and the language of the chart. In a
chart below 480 px the button is only this word.

## What a logarithm shows

On a linear axis the same amount has the same height everywhere, on a
logarithm the same percentage: the way from 100 to 200 is as high as the one
from 10,000 to 20,000. That is useful when prices have changed a lot in what a
chart shows. A coin that went from 370 to 100,000 in ten years is a flat line
at the lower edge for most of that time on a linear axis, and a logarithm shows
how much it gained and lost in each of these years. Over a day or a week the
two look nearly the same.

- A logarithm changes no price. The axis, the crosshair, the legend, indicators and what other modules draw say the same numbers as before, and only the heights are others.
- The labels stay round. The steps between them grow with the price, for example 50, 60, 80, 100.
- **The legend says `Log`,** also with `legend: false`, and no option takes this away. Without it a trader would read distances wrongly, because most of the time a logarithm looks like any other axis.
- Only the prices are on it. Every other pane, such as the one of the RSI, is always linear.

## What percent shows

The axis writes the change since one close instead of the price: `+5%` stands
where the price is 5% above it. The tags of the last price and of the crosshair
have the percentage above the price. The two choices do not depend on each
other, so percent can be on a logarithm too.

There are two closes that it can count from, and the list has both as soon as
percent is chosen:

- `From the first visible bar`: the close of the bar at the left edge. It is another one after every scroll and every zoom, and so are all percentages.
- `From the start of a day`: the trader picks a day, and the last close before that day began counts. It stays the same wherever the chart is scrolled, and is the same on `5m` and on `1D`.

The legend always says since when, for example
`% since the close of Mar 11, 2026`, also with `legend: false`.

- The day is picked in a calendar of the chart, in its colors and its language, which also says on which day a week begins. The name of the month leads to all months and to the years. With the keyboard: the arrows, Home and End within a week, Page Up and Page Down for a month, with Shift for a year.
- The calendar needs `Temporal`, which Chrome has from 144 on, Firefox from 139 and Safari from 27.3. Another browser shows its own date field, and nothing else is different. A polyfill that your page puts at `globalThis.Temporal` before the calendar opens gives it to all of them.
- The day is one of the exchange, in the time zone of the symbol. With bars of a week or a month it is the last one that had ended before the day began.
- The chart loads back to a picked day by itself, at most five pages. Until it is there the axis has prices, and the legend says `Loading back to Mar 12, 2026`. If five pages are not enough, for example for a year on `1m`, the legend says that the day is too far back, and the percentages count from the first visible bar. If the history begins after that day, its first bar counts.
- A picked day stays while the axis writes prices, and counts again with percent.
- Nothing can be counted from a close at or below 0. Then the axis has prices, and the legend says `No percentage: at or below 0 at the close of Apr 20, 2020`.
- **Everything else stays in prices.** The alerts, the values of indicators and what a screen reader hears of the chart are as before. The legend has the prices too, and the change of the bar behind its close.

## What an index shows

`Index 100` is percent in other numbers: the close that everything is counted
from is 100, and a price that is 8.41% above it stands at 108.41. All of the
section above is true for it too: the two closes to count from, the picked day,
the prices of alerts and indicators.

- It is easier to read when prices have changed a lot: at 340 something costs 3.4 times as much, which in percent is `+240%`.
- The labels at the axis are plain numbers. Every other number of an index has the word in front, `Index 108.41`, so that nobody takes it for a price, and the price is always next to it.
- The legend says what is 100, for example `Index: the close of Mar 11, 2026 = 100`. If nothing can be counted from that close, it says `No index` and the reason, and the axis has prices.
- Next to [compared symbols](compare.md) the axis can show an index too. A trader who has chosen prices sees percent there, never an index.

To leave it out of your menu, say what you want in it:

```ts
import { priceScale } from '@candlespan/chart-types/scales';

export const scales = priceScale({ available: ['logarithmic', 'percent'] });
```

## Prices at or below 0

A logarithm has no place for a price at or below 0, and such prices exist: a
barrel of oil cost -37.63 dollars at the end of 20 April 2020. While a bar with
one is in view, the axis is linear, and the legend says
`Linear: OIL has a price near or below 0`. Once it is out of view, the
logarithm is back. Nobody has to choose it again, and `onChange` does not hear
of it.

- The same goes for a price above 0 that is nearer to 0 than about half a `tickSize` of the symbol. It rounds to 0, so no range of a logarithm begins below it, and it could not be seen.
- Only the bars decide this. Where a calculated value, such as a lower band, is at or below 0, its line has a gap.
- A range that a trader makes by hand ends above 0 too. So what is placed at the lower edge of the chart has a price of at least one `tickSize`.
- While a trader drags something that a module has drawn, the scale stands still. A price that arrives meanwhile counts after the release.

## Save it for a user

The chart keeps `scale`, `labels` and `since` with everything else that a
trader sets. Store what `onSave` gives and give it back as `saved`, see [Save what a trader sets](saving.md).

- What was picked stays as long as the chart, also when the module is replaced. `initial` counts for a chart whose trader has not picked anything, and it is not stored.
- A stored field that is not valid gets its default: a linear scale, prices, the first visible bar. The other fields are used. What is stored stays until the trader picks something, and what a newer version has saved does no harm. If nothing of it can be used, `onError` hears of it, and of every field of `initial` that is not valid.
- `onChange` is for something of yours that shows the scale. If it throws, `onError` gets that, and the scale stays on the chart.

## Your own button

With `controls: false` nothing of this module is above the chart, and your button
calls `set`:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { priceScale } from '@candlespan/chart-types/scales';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const button = document.createElement('button');
  const showScale = () => {
    const logarithmic = chart.modules.priceScale?.now.scale === 'logarithmic';
    button.setAttribute('aria-pressed', String(logarithmic));
    const isOther = logarithmic && chart.state.scale === 'linear';
    button.textContent = isOther ? 'Log (linear because of the prices)' : 'Log';
  };
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [priceScale({ controls: false, onChange: showScale })],
    onChange: showScale,
  });
  button.onclick = () => {
    const scale = chart.modules.priceScale;
    scale?.use({ scale: scale.now.scale === 'linear' ? 'logarithmic' : 'linear' });
  };
  container.before(button);
  showScale(); // `onChange` begins with the first change
}
```

`now` is what was picked. `chart.state.scale` and `chart.state.priceLabels`
are what the chart shows. So they are `'linear'` and `'price'` while a price at
or below 0 is in the way or a picked day loads, and while the code of this
module is still loading. This is about what is drawn, so it follows one frame
later, and [`onChange` of the chart](options.md#state) hears of it then.

Our own button does the same: the word on it is what is shown, and the marks in
its list are at what was chosen. If another module has the axis in percent while
a trader has chosen prices, the mark is at percent, and `Price` cannot be picked.

## Options

| Option      | Default                               |                                                                                                                                                                           |
| ----------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `available` | `['logarithmic', 'percent', 'index']` | What can be picked besides prices on a linear scale. With a list of yours, what a later version adds does not come into the menu by itself. With `[]` there is no button. |
| `initial`   | prices, linear                        | What a chart starts with: a choice such as `{ labels: 'percent' }`. It counts until the trader has chosen something.                                                      |
| `onChange`  | none                                  | Gets the choice as `{ scale, labels, since }` after every change, whoever made it. Not for `initial`, and not when the chart shows something else than was chosen.        |
| `controls`  | `true`                                | Whether there is a button above the chart.                                                                                                                                |
| `place`     | `'end'`                               | Where the button stands: `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                                                                |

A wrong value or an unknown name throws.

## Change it from your code

`chart.modules.priceScale` changes one chart:

- `use(choice)` takes what `now` and `onChange` give. What you leave out stays as it is.
  - `scale` is `'linear'` or `'logarithmic'`.
  - `labels` is `'price'`, `'percent'` or `'index'`.
  - `since` is a day like `'2026-03-12'`, or `null` for the first visible bar.
- What is chosen already is no change, so two charts that follow each other through `onChange` do not go on for ever.
- `now` is the choice, always with all three.
- `open(button)`, `close()` and `isOpen` are for [our list at a button of yours](using-modules.md#open-our-lists-from-your-own-button).
- `update(options)` takes every option except `initial`. What you leave out stays as it is, and `undefined` puts an option back to its default. If `available` does not have what was chosen any more, the scale is linear or the axis has prices until it is there again, and `onChange` hears of both.

A module of yours can put a logarithm of its own on the axis, see
[The price scale](modules.md#the-price-scale). If several modules set a scale,
the last one in the list counts. With `priceScale()` as the last one that is the
choice of the trader, also when it is linear.
