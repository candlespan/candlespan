# Chart types

Lets a trader see the same prices in another way than as candles.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { bars, candles, chartType, line } from '@candlespan/chart-types';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const types = chartType({ available: [candles, bars, line] });
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [types] });
  chart.modules.chartType?.use('line'); // 'area' would be a compile error here
}
```

A button above the chart opens the list of what is in `available`, and a press
changes the picture at once. It works with a mouse, with touch and with the
keyboard, in the colors and the language of the chart. In a chart below 480 px
the button is only its icon. A type that you do not import is not in the code
that your page loads.

| Type            | `id`               | What it shows                                                                                                                                                                                                                                                                                                   |
| --------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `candles`       | `'candles'`        | The candles that every chart has without this module, with the look from [`candles`](options.md#look-and-input).                                                                                                                                                                                                |
| `bars`          | `'bars'`           | A stem from the lowest to the highest price, with a tick at the open on the left and one at the close on the right. In the up and down colors of the theme. Zoomed out, the ticks go. With `candles: { wicks: false }` bars keep their high and low, because there would be nothing left of a bar without them. |
| `line`          | `'line'`           | A line through the closes, in the text color of the theme. What was traded between two closes cannot be seen in it, so the legend keeps open, high and low.                                                                                                                                                     |
| `area`          | `'area'`           | The same line, with a color below it that is strongest at the top of the chart and gone at its lower edge.                                                                                                                                                                                                      |
| `baseline`      | `'baseline'`       | The line in the up color above [a price that the trader gives](#the-baseline) and in the down color below it, for example around their entry.                                                                                                                                                                   |
| `hollowCandles` | `'hollow-candles'` | Candles that tell two things. The color says whether the close is above the close before, or the same, and a hollow body says that it is above its own open. One without room for its hole is filled, and its color still tells the close before.                                                               |
| `heikinAshi`    | `'heikin-ashi'`    | [Averages](#heikin-ashi) in the shape of candles, and no prices.                                                                                                                                                                                                                                                |

## A type changes no number

A type only draws. These always go by the real prices of the bars, whatever is
picked:

- the last price, its line and its label, also in the color of the real bar
- the legend, and the name of the chart for screen readers
- the crosshair and its labels
- the price range, so nothing moves up or down when a trader picks another type. Only where a Heikin-Ashi candle goes beyond the highs and lows, there is more room
- indicators and volume
- what other modules draw at a price

## The baseline

A pick of `Baseline` opens a small form that asks for a price and begins with the
last one. Until the trader takes one, nothing on the chart changes. The row in the
legend says the price, and its button opens the form again.

Your code can give the price too, here that of a position:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { baseline, candles, chartType } from '@candlespan/chart-types';

export function show(container: HTMLElement, datafeed: Datafeed, entry: number) {
  const types = chartType({ available: [candles, baseline] });
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [types] });
  chart.modules.chartType?.use('baseline', { level: entry });
}
```

A price belongs to a symbol, and to the prices of that time. So the line has one
color, and the row says why, in two cases:

| Row                             | When                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `Baseline: no price for BTC`    | No price was given, or it is one of another symbol. It is there again with that symbol.                 |
| `Baseline: prices have changed` | The bar that was the last one when the price was given has other prices now, for example after a split. |

- Prices have changed if the open of that bar is more than 3% outside of what it shows now. A smaller change, as most dividends make one, is not found.
- If that bar is not loaded, the price counts, and the row says `Not checked for changed prices`.
- The price does not count in the price range: one far away would make the prices flat. The line then has one color, and the row still says the price.

## Heikin-Ashi

Each candle is an average of its bar and of the candle before it, so a trend has
fewer candles of the other color. Its open is a price that this bar may never
have traded. That is why the legend says `Heikin-Ashi` as long as they are
there, also with `legend: false`, and its numbers stay the real ones.

An average needs the bars before it. While there are older bars that are not
loaded, the first 64 are left out, and the legend says `Loading older prices`
when one of them is in view. So no candle changes when the older ones arrive.
Hollow candles leave out only the first one, which needs the close before it,
and the legend says the same.

Hollow candles and Heikin-Ashi want an opaque `up` and `down` in the
[theme](theme-and-language.md). Through a translucent one the wick can be seen
in the body.

## Save it for a user

The chart keeps the type with everything else that a trader sets. Store what
`onSave` gives and give it back as `saved`, see [Save what a trader sets](saving.md).

- What was picked stays as long as the chart, also when the module is replaced. `initial` counts for a chart whose trader has not picked anything, and it is not stored.
- If it is not in `available` any more, the chart starts with the first type. `onError` hears nothing of it: that is no mistake of your page. What is stored stays until the trader picks another one. When a later list has it, it is there.
- `onChange` is for something of yours that shows the type. If it throws, `onError` gets that, and the type stays on the chart.

## A type of your own

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { candles, chartType, defineChartType } from '@candlespan/chart-types';

/** A dot at every close. */
const dots = defineChartType({
  id: 'acme/dots',
  name: 'Dots',
  layer: ({ color }) => ({
    draw(painter, { bars, from, to, x, y, theme }) {
      for (let i = from; i <= to; i++) painter.rect(x(i) - 1.5, y(bars[i]!.close) - 1.5, 3, 3, color ?? theme.text);
    },
  }),
});

export function show(container: HTMLElement, datafeed: Datafeed) {
  const types = chartType({ available: [candles, dots] });
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [types] });
}
```

- `id` is saved, so it must never change. Put a prefix of yours in front: ours have none, so a new one of ours cannot take it.
- `name` is English. `texts` of a [language](theme-and-language.md) can have its translation.
- `icon` is the path data of an SVG, 24 by 24, and is drawn as lines. Without one the menu shows the first letter of the name.
- `layer` is called when the type is picked, and again when `color` or `lineWidth` changes, and gets both. `color` is `undefined` if the page has set none: take `theme.text` then. What it returns is a layer as in the [guide for modules](modules.md#draw), with `draw` and, if you need them, `update`, `history`, `range` and `legend`. Here `legend` is a plain function, without `legendRows`.
- It stands where the candles stand, so an `order` in its layer does not count. What its `range` returns counts for the price axis like that of any other layer.
- `level: true` is for a type that needs a price from the trader. The form, the row and what is said above about prices are those of the baseline then. `layer` gets the price as `level`, and `null` while there is none: draw without it.
- **`derived: true` is a promise that nobody checks.** Set it if you draw at other heights than the prices of the bar, such as averages. The legend shows the name of the type then. Without it such a type shows wrong prices, and nothing on the chart says so.
- If one of its functions throws, see [When a type fails](#when-a-type-fails).

`defineChartType` and layers are experimental, as all of the
[module API](modules.md). The ids of our types, what you have saved, the options
and the API below stay as they are.

## Your own button

With `controls: false` nothing of this module is above the chart, and your buttons
call `use`:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { bars, candles, chartType, line } from '@candlespan/chart-types';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const available = [candles, bars, line];
  const buttons = available.map(({ id, name }) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => chart.modules.chartType?.use(id);
    return button;
  });
  const showChosen = () => {
    const chosen = chart.modules.chartType?.now.id;
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(available[i]!.id === chosen)));
  };
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [chartType({ available, controls: false, onChange: showChosen })],
  });
  container.before(...buttons);
  showChosen(); // `onChange` begins with the first change
}
```

`now` is what was picked. `chart.state.chartType` is what the chart shows:
the `id` of the type, `'candles'` while the code of this module is still loading
and after a type has failed. It is about what is drawn, so it follows one frame
later, and [`onChange` of the chart](options.md#state) hears of it then.

## Options

| Option      | Default                     |                                                                                                                                 |
| ----------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `available` | required                    | What can be picked, in the order of the menu.                                                                                   |
| `initial`   | the first one               | What a chart starts with: an `id`, or a saved choice such as `{ id: 'line' }`. It counts until the trader has picked something. |
| `onChange`  | none                        | Gets the choice as `{ id }`, with a `level` for the baseline, after every change, whoever made it, not for `initial`.           |
| `controls`  | `true`                      | Whether there is a button above the chart. With one type in `available` there is none, unless that type needs a price.          |
| `place`     | `'end'`                     | Where the button stands: `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                      |
| `color`     | the text color of the theme | Of the line, the area and the baseline between its two colors, as a CSS color.                                                  |
| `lineWidth` | 2                           | Of the line, also on the area and the baseline, 0.5 to 10 px.                                                                   |

A wrong value or an unknown name throws.

## Change it from your code

`chart.modules.chartType` changes one chart:

- `use(type, { level })` takes an `id`, or what `now` and `onChange` give. `level` is the price of a baseline for the symbol that the chart has now. It throws for a type that takes none. A baseline that is chosen already keeps its price without it. One that is not in `available` throws. The one that is chosen already is no change, so two charts that follow each other through `onChange` do not go on for ever.
- `open(button)`, `close()` and `isOpen` are for [our list at a button of yours](using-modules.md#open-our-lists-from-your-own-button).
- `now` is the choice as `{ id }`, and for a baseline with `level: { symbol, price, lastBar }`. `lastBar` is the bar by which the chart finds out that prices have changed.
- `update(options)` takes every option except `initial`. What you leave out stays as it is, and `undefined` puts an option back to its default. `available` has none. If the chosen type is missing from a new list, the first one is shown until a list has it again, and `onChange` hears of both.

## When a type fails

A type of your own can throw, and `line` and `area` do for a `color` that the
browser cannot read. The rest of the chart goes on:

- The candles are back in the next frame, and the legend says `Line: error` as long as it is chosen.
- `onError` gets one `module-error` with the reason.
- `now` stays and `onChange` is not called, so the type is there again after a reload if it works then.
- In the menu the type says why it cannot be picked. `use` and `update` try it again.
