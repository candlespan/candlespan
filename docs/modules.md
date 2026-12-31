# Write a module

A module adds something to a chart: lines, a pane, a button above it. Volume,
the indicators and the symbol search are modules, and yours can do what they do.
This guide goes from an empty file to a package on npm. How a page uses modules
is in [Use modules](using-modules.md).

**The module API is experimental** until the drawing tools and the full user
interface are built with it. Until then a new version can change it.

- [Do you need one?](#do-you-need-one)
- [Start](#start)
- [The whole example](#the-whole-example)
- [What the chart calls, and when](#what-the-chart-calls-and-when)
- [Never show a value from too few bars](#never-show-a-value-from-too-few-bars)
- [Draw](#draw)
- [In the place of the candles](#in-the-place-of-the-candles)
- [The price scale](#the-price-scale)
- [Something that can be pressed or dragged](#something-that-can-be-pressed-or-dragged)
- [Take every press for a while](#take-every-press-for-a-while)
- [A pane of its own](#a-pane-of-its-own)
- [Buttons in the legend](#buttons-in-the-legend)
- [An element at a price](#an-element-at-a-price)
- [A popup above the chart](#a-popup-above-the-chart)
- [Beside the chart](#beside-the-chart)
- [Follow and change the chart](#follow-and-change-the-chart)
- [Another symbol](#another-symbol)
- [Settings of a trader](#settings-of-a-trader)
- [Texts and translations](#texts-and-translations)
- [An API with types](#an-api-with-types)
- [Clean up](#clean-up)
- [When a module fails](#when-a-module-fails)
- [What the page around it expects](#what-the-page-around-it-expects)
- [Load it later](#load-it-later)
- [Test it](#test-it)
- [Publish it](#publish-it)

## Do you need one?

If you want lines or columns with one value per bar, write an indicator. That is
a function and a few facts about it. The menu, the settings form, the legend, the
colors and the saved lists come for free:

```ts
import type { Bar } from '@candlespan/core';
import { defineIndicator } from '@candlespan/indicators';

/** The highest and the lowest price of the last bars, for every bar. */
export const channel = defineIndicator({
  id: 'channel',
  name: 'Channel',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 1, max: 100 },
    color: { type: 'color', label: 'Color', default: '#3b82f6' },
  },
  warmup: ({ length }) => length - 1,
  pane: 'main',
  plots: { high: { type: 'line', color: 'color' }, low: { type: 'line', color: 'color' } },
  calculate(bars, { length }) {
    const over = (pick: (last: readonly Bar[]) => number) =>
      bars.map((_, i) => (i < length - 1 ? NaN : pick(bars.slice(i - length + 1, i + 1))));
    return {
      high: over((last) => Math.max(...last.map((bar) => bar.high))),
      low: over((last) => Math.min(...last.map((bar) => bar.low))),
    };
  },
});
```

All fields are in [Write an indicator](indicators.md#write-an-indicator). For
everything else, such as lines at a price, elements above the chart or a change
of the symbol, read on.

Not possible yet: labels of your own on the time axis.

## Start

You need Node 22.18 or newer. Make a folder for your module, with these files. The
`package.json` is already the one that you publish later:

```json
{
  "name": "candlespan-module-high-low",
  "version": "0.1.0",
  "description": "Lines at the highest and the lowest price of the last bars, for Candlespan charts",
  "keywords": ["candlespan-module"],
  "license": "MIT",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "sideEffects": false,
  "scripts": {
    "dev": "vite",
    "build": "tsc",
    "prepack": "npm run build"
  },
  "peerDependencies": {
    "@candlespan/core": "^0.1.0"
  },
  "devDependencies": {
    "@candlespan/core": "^0.1.0",
    "typescript": "^5.9.0",
    "vite": "^8.0.0"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "es2022",
    "lib": ["es2022", "dom", "dom.iterable"],
    "module": "nodenext",
    "types": [],
    "strict": true,
    "declaration": true,
    "rootDir": "src",
    "outDir": "dist"
  },
  "include": ["src"]
}
```

`src/index.ts` is the module. The smallest one that shows something is an object
with a name and a function `attach`:

```ts
import type { ChartModule } from '@candlespan/core';

export function highLow(): ChartModule {
  return {
    name: 'high-low',
    attach({ main }) {
      main.addLayer({
        draw: (painter, { width }) => painter.rect(0, 40, width, 1, '#f2b13c'),
      });
    },
  };
}
```

If it fails, the chart says `high-low: error`. With `title: 'High/Low'` next to
the name it says `High/Low: error`, and a page can translate that like your other
[texts](#texts-and-translations). `onError` gets the name in any case.

To look at it you need a page. `index.html`:

```html
<!doctype html>
<div id="chart" style="height: 480px"></div>
<script type="module" src="./demo.ts"></script>
```

`demo.ts` is the [quick start](../README.md#quick-start) of the README, with
`import { highLow } from './src/index.ts'` and `modules: [highLow()]` in the
options. Then:

```sh
npm install
npm run dev
```

The page shows made-up candles and a yellow line 40 pixels below the top edge.

Files in `src` import each other with `.js`: `./other.js`, also for `other.ts`.

`npm run build` checks the types in `src` only. For `demo.ts` and your tests add a
`tsconfig.demo.json` and run `npx tsc -p tsconfig.demo.json`:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": { "rootDir": ".", "noEmit": true, "allowImportingTsExtensions": true },
  "include": ["src", "*.ts"]
}
```

To try a change in Candlespan itself, run `npm run build && npm pack` in your copy of its
repository, and `npm install` with the path to the file that it writes in your folder.

## The whole example

A line has to be at a price, move with the last bar and work with every symbol.
This is the finished module, [`examples/modules/high-low.ts`](../examples/modules/high-low.ts):

```ts
import type { Bar, ChartModule } from '@candlespan/core';
import { legendRows } from '@candlespan/core/legend-rows';

export interface HighLowOptions {
  length?: number; // how many bars count, up to the last one. Default 20
}

/** Throws for a wrong option, before anything has changed. */
function lengthOf({ length = 20, ...others }: HighLowOptions): number {
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) {
    throw new TypeError(`highLow: unknown option "${unknown}"`);
  }
  if (!Number.isInteger(length) || length < 1) {
    throw new RangeError(`highLow: "length" has to be a whole number from 1 on, not ${length}`);
  }
  return length;
}

/** Lines at the highest and the lowest price of the last bars, and both prices in the legend. */
export function highLow(
  options: HighLowOptions = {},
): ChartModule<'highLow', { update(options: HighLowOptions): void }> {
  const initial = lengthOf(options);
  return {
    name: 'highLow',
    attach({ main, redraw, text, watch }) {
      // Everything that changes is in here, because one module can be in several charts.
      let length = initial;
      let bars: readonly Bar[] = [];
      let complete = false;
      let found: { first: number; high: number; low: number } | null = null;
      let textColor: string;

      const search = () => {
        found = null;
        // There are older bars, and one of them can be higher than all that are loaded.
        if (bars.length < length && !complete) {
          return;
        }
        const first = Math.max(0, bars.length - length);
        let [high, low] = [-Infinity, Infinity];
        for (const bar of bars.slice(first)) {
          high = Math.max(high, bar.high);
          low = Math.min(low, bar.low);
        }
        found = { first, high, low };
      };

      watch(({ theme }) => {
        textColor = theme.text;
      });
      main.addLayer({
        // The chart reads this in every frame, and loads older bars until there are enough.
        get history() {
          return length;
        },
        update(data) {
          bars = data.bars;
          complete = data.complete;
          search();
        },
        range: (_from, to) => (found && to >= found.first ? { min: found.low, max: found.high } : null),
        draw(painter, { barWidth, theme, width, x, y }) {
          if (!found) {
            return;
          }
          const left = x(found.first) - barWidth / 2;
          for (const price of [found.high, found.low]) {
            painter.rect(left, y(price), width - left, 1, theme.crosshair);
          }
        },
        legend: legendRows(() => ({
          label: `${text('High/Low')} ${length}`,
          values: found ? [found.high, found.low].map((price) => ({ text: main.format(price), color: textColor })) : [],
        })),
      });

      const update = (changes: HighLowOptions) => {
        length = lengthOf({ length, ...changes }); // what is left out stays, `undefined` is the default
        search(); // `update` of the layer is only called when the bars are others
        redraw();
      };
      return { api: { update } };
    },
  };
}
```

`attach` runs once for every chart that has the module. `main` is the pane with
the candles, and a layer is what a module draws in a pane. The rest of this guide
goes through the parts.

## What the chart calls, and when

A module never pushes values to the chart. The chart asks its layers for a
picture, in every frame in this order:

|                                                                     | When                                                                                                                                                                   |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `update({ bars, symbol, interval, complete, waited, changedFrom })` | Only if the bars are others than in the last frame, so after every new price. Again with the same bars if the `format` of the page has thrown in it and may work again | Calculate here, and keep it fast. `bars` are the very bars that the candles are drawn from, so your values never lag behind them. `symbol` is the [`SymbolInfo`](datafeed.md). `waited` says how many milliseconds the oldest change among them has waited for this frame. It is long after a time without frames, such as in a hidden page. All bars before the index `changedFrom` are the same objects as at the last update of this layer, so you can keep what you have calculated from them alone. It is optional: without it anything can have changed. |
| `range(from, to)`                                                   | When the picture changes, sometimes twice                                                                                                                              | What has to fit on the axis while the bars `from` to `to` are visible, or `null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `draw(painter, frame)`                                              | When the picture changes                                                                                                                                               | See [Draw](#draw).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `legend: legendRows((index) => …)`                                  | In every frame, also if only the crosshair has moved. Also if the page has turned the legend or its rows off: a row with `always: true` is shown then too              | The row in the legend, or `null`. The chart alone cannot draw rows, so the function goes through `legendRows` of `@candlespan/core/legend-rows`. `index` is the bar under the crosshair, otherwise the last one.                                                                                                                                                                                                                                                                                                                                               |
| `hit(at, frame)`                                                    | Not in a frame: when a mouse moves over the pane, at a press and at a right click                                                                                      | See [Something that can be pressed or dragged](#something-that-can-be-pressed-or-dragged).                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

`other` is not a function: with it the layer stands in the prices of [another symbol](#a-line-of-another-symbol).

- Only `draw` is required.
- `history` and `order` are read in every frame, so they can be getters.
- `future(index)` is for a layer that shows something after the last bar. It says when a place there begins, in Unix milliseconds UTC. The first place is `bars.length`. With it the time axis and the crosshair go on to the right of the last bar, with a `≈` in front of each time, because no bar is there yet. The first layer that has `future` is asked, and `legend` still gets the last bar. Without such a layer the axis ends at the last bar.
- `update` is about bars only. If an option of yours changes, calculate again yourself and call `redraw()`, as `highLow` does.
- While there are no bars, or the chart has no size, no function of a layer is called. So do not hand a price from here to the page: in a hidden chart it would stand still, while `live` stays `true`. The page has [`onReadout`](datafeed.md#the-last-price-for-your-page) for that, which says `null` then.
- `bars` and the bars in it are frozen. Nobody can change a price by accident: sort or edit a copy. `frame` is frozen too, because all layers of a pane get the same one.
- The chart does not wait for these functions. A layer that calculates in a worker or on a server starts that in `update`, and calls `redraw` when it has the new ones. Until then draw an old value only at a bar that has not changed since, with all bars before it that the calculation had, and none after another symbol or interval.

## Never show a value from too few bars

A chart loads its history in pages. The highest price of the last 500 bars is a
wrong number while only 300 of them are loaded, and a trader cannot see that. So
two things belong together:

- `history` tells the chart how many bars your layer needs before the first visible one. It loads older bars until they are there, or until there are no older ones. Without `history` it loads what the view needs.
- `needsBefore(time)` is for a layer that needs one bar from long ago, such as the start of a line, or the first bar of a sum. The chart asks it before it lets its oldest bars go, above [`view.maxBars`](options.md#look-and-input): with `true` all stay. What `history` asks for stays anyway.
- `complete` in `update` is `false` as long as older bars exist that are not loaded. Until your value has all bars that it needs, or `complete` is `true`, **show nothing**: no line, and no number in the legend. A gap is honest, a wrong number is not.

In `highLow` that is the line `if (bars.length < length && !complete) return`.

## Draw

`draw` gets a painter and the frame. All lengths are CSS pixels from the top left
corner of the pane, and what is outside of the pane is cut off.

| `painter`                                              |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rect(x, y, width, height, color, opacity?)`           | A rectangle with sharp edges, at least one pixel of the screen wide and high. With a size of exactly 0, or with a `NaN`, nothing is drawn. Also the best way to draw a horizontal line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `line(points, width, color, opacity?)`                 | A smooth line through `[x0, y0, x1, y1, ...]`. A point that is `NaN` leaves a gap.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `fill(one, other, color, opacity?, fade?)`             | The area between two lines, for example down to the lower edge of the pane or between the two edges of a band. Both have as many points and the same x at each of them, and x goes in one direction. Another number of points or another x is an error. A point that is `NaN` in one of them leaves a gap. Where the lines cross, the area goes on on the other side. Its edge is not smooth, so draw a `line` on it. Let an area that goes to an edge of the pane end a pixel beyond it: what is outside is cut off, and an edge on half a pixel of the screen could leave the last one empty. With `fade: { full, none }` it ends softly: at the height `full` it has its opacity, at `none` it is gone. |
| `axisLabel(value, text, color)`                        | A label at a value of the axis of this pane, in a box with a border in this color. The text is shown as it is, so write it with `main.format` or `pane.format`, or with the decimals that it needs. A value outside of the pane has no label.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `text(x, y, text, { color, size, align, background })` | A text in the plot, above all shapes and candles. `y` is its middle, and `x` its left end, or its middle or right end by `align`. `background` puts a translucent box behind it, so that it can be read over candles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

| `frame`                 |                                                                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bars`, `from`, `to`    | The bars, and the first and the last visible one. Draw only those.                                                                                                            |
| `x(index)`, `y(value)`  | The center of a bar, and the place of a value on the axis of this pane. `NaN` for a value without a place, which is one at or below 0 on a [logarithm](#the-price-scale).     |
| `value(y)`              | The opposite of `y(value)`: the value at a place. It is not on a tick, so round it before you show or send it.                                                                |
| `width`, `height`       | Of the pane.                                                                                                                                                                  |
| `legendHeight`          | How much of the pane the legend covers at the top, 0 without one.                                                                                                             |
| `barWidth`, `bodyWidth` | Of a bar with the gap next to it, and of the body of a candle. `painter.rect(x(i) - bodyWidth / 2, y, bodyWidth, height, color)` is exactly as wide as the candle of bar `i`. |
| `wickWidth`             | Of a wick, a whole number of pixels of the screen, and 0 with `candles: { wicks: false }`.                                                                                    |
| `theme`                 | The colors of the chart. Read them in every frame, and a new theme is there at once.                                                                                          |

- **Draw all rectangles first, then all areas, then all lines.** Every change between them is more work for the graphics card, and so is every other color of a line. With thousands of bars a layer that takes turns makes the chart slow.
- **For the same candles as ours**, as they are with `candles: { hollow: false }`, draw a wick if `wickWidth` is not 0, then a body if `bodyWidth > wickWidth`. Below 3 pixels of the screen per bar a body is as wide as its wick, and we draw only the wick. Leave out a shape that begins below the pane, with `y(upperPrice) > height`. Any other goes from `top = Math.min(y(upperPrice), height - 2e-9)` to `y(lowerPrice)`, or to `Math.min(y(lowerPrice), height)` if `top > height / 2`, and is `1e-9` high if that is 0. Without this a flat shape is not drawn, and one that begins at the lower edge lies below the pane. One pixel can still differ: from 3 pixels per bar on we also draw a body that is as wide as its wick, and if open and close are at the low, it is one pixel below the wick. On a [logarithm](#the-price-scale) a lower price can be without a place: take `const at = (price: number) => (Number.isNaN(y(price)) ? height + 1 : y(price))` instead of `y`, and the candle goes on to the lower edge. With `NaN` it would be flat at its high and look like a real price.
- What is drawn later is on top. In a pane that is the grid, all layers with `order: 'below'`, the candles, the line at the last price, all other layers, and those with `order: 'front'`. Layers with the same `order` follow the order of `modules`. `'front'` is for what no other module may cover.
- Labels on the axis lie above each other in the same order. Half of a number can be read as another one, so where labels meet, only the one on top has a text: the later one, or the last price. A value that must be readable in any case belongs into the legend too. With `priceAxis: false` there are no labels, and none in a pane that is lower than 18 pixels.
- A color is any CSS color except `var(...)`. `opacity`, 0 to 1 and by default 1, goes on top of the alpha of the color. A candle needs an opaque one, or its wick can be seen through the body. A color that cannot be read and another opacity are errors, see [When a module fails](#when-a-module-fails).
- Pieces of a line in one color that follow each other are painted as one line. Where they cross, a translucent color does not get darker.
- Your layer needs nothing for a browser without WebGL2. The same painter draws on a [2D canvas](../README.md#browsers) there, with the same rules.

## In the place of the candles

`setType` puts a layer where the candles stand. This one draws a dot at every close:

```ts
import type { ChartModule } from '@candlespan/core';

/** A dot at the close of every bar, in the place of the candles. */
export function dots(size = 3): ChartModule {
  return {
    name: 'dots',
    attach({ setType }) {
      setType({
        id: 'acme/dots',
        name: 'Dots',
        layer: {
          draw(painter, { bars, from, to, theme, x, y }) {
            for (let i = from; i <= to; i++) {
              painter.rect(x(i) - size / 2, y(bars[i]!.close) - size / 2, size, size, theme.text);
            }
          },
        },
      });
    },
  };
}
```

- **A type draws, and changes no number.** The last price with its line and its label, the prices in the legend and under the crosshair, the name for a screen reader and all other modules stay with the real bars.
- `id` is what a page reads in [`state.chartType`](options.md#state), so give it a prefix of yours. `name` is English and is translated like `text`.
- `derived: true` is for shapes at values that are no prices of their bar, such as averages. The legend shows the name then, also with `legend: false`: the prices next to it are not the ones that a trader sees drawn.
- The layer is like any other: `update`, `history`, `legend`, and `range` if it draws beyond the highs and lows. Only its `order` and its `hit` do not count. It lies above the layers with `order: 'below'` and under all others.
- If several modules set a type, the last one in the list counts, as with themes. `setType(null)` means "nothing from this module" and not "candles": the type of a module before it in the list comes back.
- If one of its functions throws, the module is removed, as with [any other failure](#when-a-module-fails), and the candles are back in the same frame.

## The price scale

`setScale` changes the price axis of the main pane: `logarithm` is how prices are
spread over it, and `labels` what it writes. To let traders choose, add
`priceScale()` of `@candlespan/chart-types/scales`, and nothing here is needed. On a logarithm the
same percentage has the same height at every price:

```ts
import type { ChartModule, Logarithm } from '@candlespan/core';

/** A logarithm with a label wherever there is room for one, at the next whole step of the price. */
export function ratioScale(): ChartModule {
  const logarithm: Logarithm = {
    to: (price) => Math.log(price),
    from: (place) => Math.exp(place),
    ticks({ min, max }, height, step, spacing) {
      const count = Math.floor(height / spacing);
      const priceOf = (i: number) => min * (max / min) ** ((i + 0.5) / count);
      return Array.from({ length: count }, (_, i) => Math.round(priceOf(i) / step) * step);
    },
  };
  return { name: 'ratio-scale', attach: ({ setScale }) => setScale({ logarithm }) };
}
```

- `to` is asked only for prices above 0. There it has to give a finite number that rises with the price. `from` is the opposite.
- `ticks` gets the range and the height of the pane, `step`, the tick size of the symbol, `spacing`, the pixels from one label to the next at least, and `offset`: 0 for prices and for an index. For percentages it is 100, because +10 % stands at 110, and the range and `step` are in percent then. `spacing` is 40 or more: where two neighbors would have the same text, the chart asks again with twice as much. What is not in the range is left out.
- **A price at or below 0 is never hidden.** While the low of a bar in view is there, or so near to 0 that it rounds to 0, the axis is linear although a logarithm was chosen. The bars alone decide that. What your layer draws at or below 0 has no place then, so a line gets a gap, and what its `range` wants there does not count.
- The chart writes `Log`, or `Linear: OIL has a price near or below 0`, under the prices itself, also with `legend: false`. [`state.scale`](options.md#state) says what is shown. Nobody changes what your module has set, and the logarithm comes back once that bar is out of view.
- `labels: percent`, with `percent` from `@candlespan/chart-types/scales`, writes the change since the close of the first visible bar: `+5%` at the ticks, and in the tags of the last price and of the crosshair the percentage above the price. **Everything else stays in prices**: `range`, `Frame.y` and `Frame.value`, `format` of the main pane, and the labels that your layers write. So a line of an order needs nothing new, and it says the price that is sent.
- `labels: index100`, also from `@candlespan/chart-types/scales`, is the same in other numbers: 100 where 0 % is, and `Index 108.41` in the tags. `ticks` of a logarithm gets the `offset` 0 for it. Everything that is said here about percentages is true for it too.
- The chart writes since when, `% since the close of Mar 12, 2026`, in the same line as `Log`, and behind it the change of the bar whose prices the legend has. The date is written as at the crosshair, also by a `timeAxis.format` of the page. If that first close is at or below 0 nothing can be counted from it: the axis has prices, and the line says `No percentage: at or below 0 at the close of Apr 20, 2020`. [`state.priceLabels`](options.md#state) is what is shown.
- `since: '2026-03-12'`, next to `labels: percent`, counts from the start of a day instead: from the last close before that day began at the exchange, so the base stays when the chart is scrolled, and one day has one number on every interval up to a day. The chart loads back to it, at most five pages. Until it is there the axis has prices and the line says `Loading back to Mar 12, 2026`. If five are not enough, the percentages count from the first visible bar, and the line says `Mar 12, 2026 is too far back for 1m` in front of that. If the history begins later, its first bar is the base.
- While a trader drags something the scale stands still. Another setting or such a price counts after the release, and the percentages go on from the same close until then.
- If several modules set a scale, the last one in the list counts with its whole setting. `setScale({})` is a linear scale with prices, `setScale(null)` means "nothing from this module": the setting of a module before it in the list comes back.
- If one of the three functions throws or gives no number, the module is removed, as with [any other failure](#when-a-module-fails), and the axis is linear.

## Something that can be pressed or dragged

A layer with a function `hit` says what is near a pointer, and what a trader can
do with it. This line at a price can be moved:

```ts
import type { ChartModule, Frame, Hold, PointerAt } from '@candlespan/core';

/** A line at a price that a trader can move, with a finger after a tap on it. The right button takes it back to `start`. */
export function movableLevel(start = 100, onMove?: (price: number) => void): ChartModule {
  return {
    name: 'movable-level',
    attach({ main, redraw }) {
      let price = start;
      let tick: number; // of the symbol
      let selected = false;
      let frame: Frame; // the newest one, because the pane can get another height during a drag

      const drag = (at: PointerAt): Hold => {
        const before = price;
        const grip = frame.y(price) - at.y; // the line keeps its distance to the pointer
        return {
          move({ y }) {
            // A height lies between two ticks. Not beyond the last one at either end of the scale, where nobody can see it.
            const [lowest, highest] = [Math.ceil(frame.value(frame.height) / tick), Math.floor(frame.value(0) / tick)];
            const ticks = Math.min(highest, Math.max(lowest, Math.round(frame.value(y + grip) / tick)));
            price = Number((ticks * tick).toPrecision(15)); // without the float error of the product
            redraw();
          },
          release: () => onMove?.(price), // where the last move has put it
          cancel() {
            price = before;
            redraw();
          },
        };
      };

      main.addLayer({
        update({ symbol }) {
          tick = symbol.tickSize;
        },
        draw(painter, drawn) {
          frame = drawn;
          painter.rect(0, frame.y(price), frame.width, selected ? 2 : 1, frame.theme.up);
        },
        hit: (at, { y }) => ({
          distance: Math.abs(y(price) - at.y),
          press() {
            selected = !selected;
            redraw();
          },
          ...(at.touch && !selected ? {} : { drag }),
          menu() {
            price = start;
            redraw();
            onMove?.(price);
            return true;
          },
        }),
      });
    },
  };
}
```

`hit` gets where the pointer is and the frame that was drawn last. `at` has `x` and
`y` from the top left corner of the pane, the `value` at this height, which is not
on a tick either, the `index` of the bar at this place, which can lie right of the
last one, `touch` for a finger, the keys `shift`, `ctrl` (Cmd on a Mac) and `alt`,
and `reach`. It returns `null`, a hit or several:

|                 |                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `distance`      | From the pointer, in CSS pixels, 0 for something under the pointer itself. It counts up to `at.reach`: 6 for a mouse and a pen, 22 for a finger. With a finger one without `drag` counts only up to 12, or up to 22 beside one that is `guarded`.                                                                                                                                                    |
| `cursor`        | Of a mouse over it. By default `ns-resize` with `drag`, else `pointer` with `press`.                                                                                                                                                                                                                                                                                                                 |
| `press(at)`     | A click or a tap: the pointer is up again and has moved less than 5 pixels. `at` is where it went down. Without `press` a tap shows the crosshair, as everywhere else.                                                                                                                                                                                                                               |
| `drag(at)`      | The pointer has moved 5 pixels. `at` is where it went down. Returns the functions `move(at)`, `release(at)` and `cancel(reason)`. Without `drag` the chart moves.                                                                                                                                                                                                                                    |
| `menu(at)`      | The right button, a click with Ctrl on a Mac, or a finger that goes up after it has rested for 500 ms. `at` is where the click is, or where the finger went down. Return `true` if it is yours: then the browser shows no menu, and the finger does not press. With `false` its `items` count, then the next nearest one is asked, and in the end the browser shows its menu, or the finger presses. |
| `items`         | For the menu of [`contextMenu`](context-menu.md), below the `title` of the hit: a function that gives them, each with a `key`, a `label` and `run()`. Or `'row'`: those of the buttons that the layer has in its row of the legend.                                                                                                                                                                  |
| `title`, `icon` | For the list that opens when several things are in reach, see below. The title is a text that you have translated. Without one the hit is not in the list. The icon is the path of an SVG, 24 by 24.                                                                                                                                                                                                 |
| `selected`      | The trader has chosen this one. It gets the drag when several are in reach.                                                                                                                                                                                                                                                                                                                          |
| `guarded`       | For what must not be moved by mistake, as the line of an order: the list that asks which one is meant, `hitList` of `@candlespan/core/hit-list`.                                                                                                                                                                                                                                                     |
| `covers`        | The pointer is on something that covers the plot, such as a label. This hit wins alone.                                                                                                                                                                                                                                                                                                              |
| `inside`        | The pointer is only inside of a shape, not on its edge. It counts when nothing else is in reach, and a drag moves the chart.                                                                                                                                                                                                                                                                         |

With several things in reach, also of different modules:

- The nearest one with `press` gets a click or a tap, and the nearest one with `drag` gets a drag. These can be two. Of equally near ones it is the one in front, which was drawn later. Within a layer it is the one that `hit` names first.
- The one that is `selected` gets the drag in any case. If it has no `drag`, the chart moves.
- **If one of them is `guarded`, nobody is picked silently.** A click, a tap and the right button open a list with all that have a `title`. A drag moves the one that is `selected`, and without one the chart. So nobody moves an order who meant the line beside it.
- **The list "Several things here"** calls `press(at)` of the one that is picked, with the place that has opened it. If the right button or a finger that rested has opened it, `menu(at)` comes first, and `press` if that does not return `true`. A pick never drags. `title` is read again after every frame: a changed one is written, and without one the hit leaves the list. In the first 500 ms the list takes no click, because that is the second one of a double click.
- What has nothing but `menu` or `items` is asked after all others.

The list comes with what is `guarded`, so a page cannot forget to load it:

```ts
import type { Hit } from '@candlespan/core';
import { hitList } from '@candlespan/core/hit-list';

/** An order `distance` pixels from the pointer. */
export const orderHit = (distance: number, title: string, open: () => void): Hit => ({
  distance,
  title,
  guarded: hitList,
  press: open,
});
```

It adds 2 kB to the page. A list of your own is
an object with `open(question)`, see `HitList` in the types. If several things
bring one, that of the front one opens. If a list throws, that is a failure of the
module that has brought it. Then the list is gone, and nothing was pressed.

Each drag ends with exactly one call of `release` or `cancel`:

| `reason`                      |                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `pointer`                     | The browser has taken the pointer away, for example for a menu or another window.                                         |
| `escape`, `hidden`, `covered` | The Escape key, the page is not seen any more, or a dialog of a chart has opened over it.                                 |
| `taken`                       | A module [takes every press](#take-every-press-for-a-while) now, or has ended that.                                       |
| `symbol`, `interval`, `input` | The chart has got another one.                                                                                            |
| `picture`                     | The chart cannot draw, has no size, the layer is gone, or the [logarithm](#the-price-scale) under the pointer has failed. |
| `module`, `destroyed`         | Your module leaves the list, or the chart is destroyed.                                                                   |

- **`cancel` means: put back what was there.** The trader has not released it, so do not use the last place.
- **A line over the whole width that always has `drag` for a finger blocks scrolling of the page:** a swipe that begins on it never scrolls. So give it `drag` after a tap, as above.
- What counts is the value of the last `move`, which the trader has read. `release` can come from another place. Its `at.edge` says that the pointer was at the upper or lower end of the pane or beyond it, where a price may have been cut.
- A pointer can be faster than the pictures. Where a price that nobody has seen would do harm, as with an order, keep the one that `draw` has shown and use that in `release`.
- With `drag` the price scale of the pane stands still from the press until the end, also when a new price is outside of it, and nothing zooms or moves the chart. During a drag there is no crosshair.
- `hit` is called for every move of a mouse and for every press, so keep it fast. It is not called over an axis and while nothing is drawn.
- Not everybody can drag. Give the same thing another way too, such as the field in [Buttons in the legend](#buttons-in-the-legend).
- Nothing may be reached by `menu` alone: a Mac has no menu key, and nobody sees that a menu is there.
- Something with only a `menu` or `items` is not in the way of anything else. It can be the whole pane: `distance: at.reach`. So the line of an indicator needs only `{ distance, items: 'row' }`.
- An open menu closes once the `title` of its hit is another one or has gone. Look in `run` whether the thing is still there: the other charts of the page can have changed it.
- What can be done at a free place goes into `addMenu({ items })`. It gets the place, with the price and the time there, and returns a group of items or `null`. With `about: 'view'` they stand with those about what the chart shows, and with `'settings'` at the end. `addMenu({ selected })` is for the menu key: the `title` and the `items` of what is selected. Without `contextMenu` in the list of the page nobody asks for any of it.
- A page turns all of it off with [`input: false`](options.md#look-and-input), but not with `drag: false`, which is about the chart.

## Select something, and keys

One thing is selected per chart, whatever module it belongs to. `takeSelection(lost)`
takes the selection, and whoever had it before hears that it is gone. `addKeys(listener)`
gets the keys while the chart has the focus. This line is selected with a click and
goes with Delete:

```ts
import type { ChartModule } from '@candlespan/core';

/** A line at a price. A click selects it, and Delete or Backspace takes it away. */
export function removableLevel(price = 100): ChartModule {
  return {
    name: 'removable-level',
    attach({ main, redraw, takeSelection, addKeys }) {
      let giveBack: (() => void) | null = null; // while it is selected
      const removeLayer = main.addLayer({
        draw: (painter, { theme, width, y }) => painter.rect(0, y(price), width, giveBack ? 2 : 1, theme.up),
        hit: (at, { y }) => ({
          distance: Math.abs(y(price) - at.y),
          press() {
            giveBack = takeSelection(() => {
              giveBack = null;
              redraw();
            });
            redraw();
          },
        }),
      });
      const removeKeys = addKeys(({ key }) => {
        if (!giveBack || (key !== 'Delete' && key !== 'Backspace')) return false;
        giveBack();
        removeLayer();
        removeKeys();
        return true;
      });
    },
  };
}
```

- **What ends a selection:** another `takeSelection`, also of your own module, a click or a tap in the chart that no hit has taken, and Escape. `lost` is called then.
- **What does not:** a drag of the chart, the wheel, the right button, a press on an axis or on a button, and another symbol. Only your module knows whether its thing is still there, so give the selection back when it goes.
- Whoever had it before can take it again in its `lost`. Then yours is called before `takeSelection` has returned.
- `takeSelection` returns what gives it back. Then `lost` is not called. When your module leaves, both end by themselves.
- A listener of `addKeys` returns `true` for a key that was for it. Then neither the chart nor the page gets it. The newest listener is asked first, of all modules.
- It hears every key, also with Ctrl, Alt or Cmd, and a key that is held down again and again: look at `event.repeat`. Do not take the keys that a browser or a screen reader needs, such as Tab.
- The chart itself has Left, Right, `+`, `=`, `-`, `0`, End and Escape. Escape first ends what is dragged, then your listeners are asked, then it ends the selection, and then it hides the crosshair.
- With the focus in a button or a field no listener is asked. With `input: { keyboard: false }` or `input: false` of the page neither.

## Take every press for a while

A tool that draws a line, or a form that wants a price from the chart, needs the
next clicks for itself, whatever lies under the pointer. `takeInput` gives it all
of them until it ends that. Here a button of the page asks for one price:

```ts
import type { ChartModule } from '@candlespan/core';
import { pointInput } from '@candlespan/core/point-input';

/** `chart.modules.askPrice.ask()`: the price of the next click or tap in the plot, or null if the trader does not want to. */
export function askPrice(): ChartModule<'askPrice', { ask(): Promise<number | null> }> {
  return {
    name: 'askPrice',
    attach: ({ takeInput }) => ({
      api: {
        ask: () =>
          new Promise((resolve) => {
            const taken = takeInput(
              pointInput({
                press({ value }) {
                  taken.end();
                  resolve(value);
                },
                cancel: () => resolve(null),
              }),
            );
          }),
      },
    }),
  };
}
```

| Function           | Called                                                                                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `press(at, frame)` | A click with the first button, or a finger that goes up without having moved 5 pixels. `at` is where it went down, and `frame` is the one that belongs to it.                                            |
| `drag(at, frame)`  | The pointer has moved 5 pixels. Return `move`, `release` and `cancel` as for a [hit](#something-that-can-be-pressed-or-dragged), with the same reasons. With `null`, or without `drag`, the chart moves. |
| `move(at, frame)`  | A mouse without a pressed button, and `null` once it has left the plot.                                                                                                                                  |
| `cancel(reason)`   | The input is over, and you have not ended it yourself.                                                                                                                                                   |

`cursor` is the one over the plot, else a crosshair. Both functions `press` and `cancel` are needed.

What ends the input, with the `reason` that `cancel` gets:

| `reason`              |                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `escape`              | The Escape key, wherever the focus is. If something is pressed or dragged, the key ends only that, and the next one the input. |
| `taken`               | Another `takeInput`, of any module.                                                                                            |
| `symbol`, `input`     | The chart has got another symbol, or `input: false`.                                                                           |
| `module`, `destroyed` | Your module leaves the list, or the chart is destroyed.                                                                        |

Nothing else does: another interval, a hidden page, a second finger or a pointer
that the browser takes away end only what is pressed or dragged, and a new price, a reload or a
theme not even that.

- **`cancel` comes after `takeInput` has returned**, also when nobody can take the input, with `input: false` of the page.
- `at.value` has all digits. A price for an order has to be on a tick, see `movableLevel` above.
- Only the plot of the main pane is yours. A press on an axis or in another pane is for the chart, and so are the wheel, two fingers and the keys.
- Buttons and elements over the plot let every press through as long as it is on. What stands there to be read can still be read.
- The second click of a double click for the last point does nothing, so nobody presses by mistake what lies under it.
- `taken.cross({ index, value })` holds the crosshair at a bar and a price, for a tool that is used with the keys. It moves with the chart until `cross(null)`.
- A module that draws at the pointer keeps `x` and `y` of the last `move`, and reads the price from the frame in `draw`: under a mouse that stands still a new price or the wheel moves the chart, and nobody calls `move`.
- A menu that is open around the chart gets an Escape and a press first, and so does a field with the focus. See [A popup above the chart](#a-popup-above-the-chart) for what yours has to do for that.
- `pointInput` adds 2 kB to the page. If its rules do not fit, write your own ones, see `InputRules` in the types. What ends the input stays with the chart, and if your rules throw, your module is out and the chart goes on. But Escape is asked for with `leaves` and `cancel`: rules that always answer `true` there keep it for ever.

## A pane of its own

`addPane` adds a pane below the candles, with an axis of its own:

```ts
import type { Bar, ChartModule } from '@candlespan/core';
import { legendRows } from '@candlespan/core/legend-rows';

const sizeOf = (bar: Bar) => bar.high - bar.low;

/** How far apart the highest and the lowest price of each bar are, as columns. */
export function barSize(): ChartModule {
  return {
    name: 'bar-size',
    attach({ addPane, text, watch }) {
      const pane = addPane({ range: { min: 0 } }); // or { range: { min: 0, max: 100 }, format: (value) => `${value} %` }
      let bars: readonly Bar[] = [];
      let color: string;
      watch(({ theme }) => {
        color = theme.text;
      });
      pane.addLayer({
        update(data) {
          bars = data.bars;
        },
        range(from, to) {
          let max = 0;
          for (let i = from; i <= to; i++) max = Math.max(max, sizeOf(bars[i]!));
          return { min: 0, max };
        },
        draw(painter, { bars, from, to, bodyWidth, theme, x, y }) {
          for (let i = from; i <= to; i++) {
            const top = y(sizeOf(bars[i]!));
            painter.rect(x(i) - bodyWidth / 2, top, bodyWidth, y(0) - top, theme.crosshair);
          }
        },
        legend: legendRows((index) => ({
          label: text('Bar size'),
          values: [{ text: pane.format(sizeOf(bars[index]!)), color }],
        })),
      });
    },
  };
}
```

- The axis fits what the layers return from `range`, with some room around it. A `range` with only a `min` in `addPane` begins there, for columns that stand on 0. With a `max` too it never moves. With neither there is no axis, and `y` and `value` give `NaN`: `draw` still runs, but only shapes at fixed places appear.
- `pane.format(value)` writes a number as the axis of this pane does: with your `format`, or with two decimals more than a price. `main.format(price)` writes a price as the chart does. Until a symbol is loaded nobody knows its `tickSize`, so without a format of your own or of the page you get all digits.
- `pane.remove()` takes the pane away, and what `addLayer` returned one layer.
- A trader pans and zooms all panes together. How high they are is up to the page, see [`panes`](options.md#look-and-input).

## Buttons in the legend

A row in the legend can have buttons, with the icon `settings`, `remove` or `again`, or the word of an `undo` button. This
module draws a line at a price, and its button opens a field for it:

```ts
import type { ChartModule } from '@candlespan/core';
import { legendRows } from '@candlespan/core/legend-rows';

/** A line at a price. A button in the legend shows a field for it: Enter takes the new price, Escape does not. */
export function level(start = 100): ChartModule {
  return {
    name: 'level',
    attach({ main, addElement, focus, redraw, text }) {
      let price = start;
      const field = Object.assign(document.createElement('input'), { type: 'number', step: 'any' });
      Object.assign(field.style, {
        color: 'inherit',
        background: 'var(--candlespan-popover)',
        border: '1px solid var(--candlespan-input)',
        borderRadius: 'var(--candlespan-radius)',
      });
      let remove: (() => void) | undefined;
      field.onblur = () => {
        remove?.(); // without elements there is no row
        remove = undefined;
      };
      const edit = (button: HTMLElement) => {
        field.value = String(price);
        field.setAttribute('aria-label', text('Price'));
        remove ??= addElement('top', field);
        field.focus();
        field.onkeydown = (event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          event.preventDefault(); // or Enter would send a form around the chart
          if (event.key === 'Enter') {
            if (!(field.valueAsNumber > 0)) return; // no price, so the field stays
            price = field.valueAsNumber;
          }
          redraw();
          button.focus(); // which closes the field
          // A low chart hides the rows that do not fit, and their buttons cannot take the focus.
          if (field.matches(':focus')) focus();
        };
      };
      main.addLayer({
        draw: (painter, { width, theme, y }) => painter.rect(0, y(price), width, 1, theme.up),
        legend: legendRows(() => ({
          key: 'level', // the row and its buttons stay when the label changes
          label: `${text('Level')} ${main.format(price)}`,
          values: [],
          actions: [{ icon: 'settings', label: text('Change the level'), run: edit }],
        })),
      });
    },
  };
}
```

- In the main pane all rows share one line, and their buttons are in the list behind the button at its end. In a pane of its own a row has its buttons itself: they show when the mouse is over it or the focus is in it, and always on a touch screen. They work with the keyboard, and pressing one never moves the chart. `label` is the name for screen readers and the tooltip.
- `run(button)` gets a button to give the focus back to later: the one that was pressed, or for `settings` in the list the one that has opened the list, which closes first. `focus()` gives it to the chart, for when that button is gone.
- To move a layer behind others, take it off and add the same object again: its row keeps its buttons and the focus.
- Give a row a `key` when its label can change: then a button that has the focus keeps it, also when its own label changes. Without one the label is the key. A key counts within one layer.
- A row with `always: true` is shown also with `legend: false` or `legend: { modules: false }`. Use it for what a trader has to know, for example that a line is missing because it could not be calculated. It needs room in its pane: in a very low chart it is hidden like any other row. In the main pane it has a line of its own. A screen reader says its label when the row appears, and again when another such row joins it, but not when only the label changes.
- `late: true` marks a value that is not of the newest prices yet: it is paler, with a dotted line, and a screen reader says so. `note` says behind the values why there are none, in the language of the chart: `note: { text: 'no answer', kind: 'error' }`. An error has a line of its own and is read out once. A `quiet` note, such as what the row is waiting for, is not read out, also with `always`.
- `extra: true` marks a value that goes first when the line has no room for all rows of the main pane. The list has it in any case.
- A row with an `again` button, to try something once more, or with an `undo` button always shows its buttons and has a line of its own. An `undo` button shows its label, so keep it to one word. If your row goes by itself, let it wait while `onHeld` said `true`: then the mouse or the focus is on it.
- With [`contextMenu`](context-menu.md) a right click on a row opens a menu with its actions. One with the icon `hide` is only there, and one with `show` is a button too. A trader who has hidden something must see how to get it back, so keep the row.
- A held Enter runs an action once. The second tap of a double tap runs nothing if the first one has put another button under the finger.

## An element at a price

`addElement(element, place)` of a pane puts an element over the chart, and the
chart moves it. This one is a label at a price, with a button that takes it away:

```ts
import type { ChartModule } from '@candlespan/core';

/** A label at a price. Its button takes it away. */
export function note(price = 100): ChartModule {
  return {
    name: 'note',
    attach({ main, text, watch }) {
      const label = document.createElement('div');
      const words = label.appendChild(document.createElement('span'));
      const button = label.appendChild(document.createElement('button'));
      Object.assign(label.style, {
        padding: '1px 6px',
        background: 'var(--candlespan-popover)',
        border: '1px solid var(--candlespan-border)',
        borderRadius: 'var(--candlespan-radius)',
      });
      button.type = 'button'; // or it would send a form around the chart
      button.textContent = '×';
      Object.assign(button.style, {
        minWidth: '24px', // room for a finger
        minHeight: '24px',
        padding: '0',
        color: 'inherit',
        background: 'transparent',
        border: 'none',
      });
      watch(() => {
        words.textContent = `${text('Note')} ${main.format(price)}`;
        button.setAttribute('aria-label', text('Remove the note'));
      });
      const remove = main.addElement(label, ({ height, legendHeight, y }) => {
        const middle = y(price);
        if (middle < legendHeight || middle > height) return null; // the price is not in the picture, or under the legend
        return { x: 8, y: middle - label.offsetHeight / 2 };
      });
      button.onclick = remove;
    },
  };
}
```

- `place(frame, crosshair)` returns the top left corner of the element in CSS pixels of the pane. The chart rounds it to pixels of the screen. What reaches out of the chart is cut off, but not what reaches into another pane.
- It is asked in every frame, after all layers have drawn, and also if only the crosshair has moved. `frame` is the one that `draw` gets. `crosshair` is `{ y, value }` with the value that stands on the axis, in the pane under the pointer. It is `null` in the others, over an axis and while the chart shows no crosshair.
- With `null` the element is hidden. It is also hidden while there is no picture: without bars, in a chart without a size, after an error, and from the moment on in which another symbol or interval is chosen. A hidden element keeps its size, so `place` can measure it before it was ever shown. One that had the focus gives it to the chart.
- Write into the element in `watch`, in `update` of a layer or in a handler of yours, not in `place`: writing and then measuring in every frame is slow.
- **Only buttons, fields and links take the pointer.** Everything else in the element acts like the chart: a drag on the text of the label pans, and the wheel zooms. A `div` with `role="button"` counts as text. Over a button the crosshair stands still, so one that moves with it does not run away from the mouse. That works in an open shadow root too. In a closed one the chart cannot see the buttons, and a press on one of them is a press on the chart.
- A later element lies above an earlier one, and a `zIndex` of yours changes that. The legend and the messages of the chart are always on top. The Tab key goes through the elements in the same order, those of the main pane first. An element that is added twice stands at the later place.
- The element gets the font, the text color and the [custom properties](#a-popup-above-the-chart) of the chart. One with `all: initial` needs `cursor: inherit` to show the cursor of the chart. For a label that is dragged with a finger set `userSelect: 'none'`, `webkitUserSelect: 'none'` and `-webkit-touch-callout: none`, or a long press selects its text. A field in it takes the selection back with `userSelect: 'text'` and `webkitUserSelect: 'text'`.
- `addElement` returns the removal, and `pane.remove()` takes the elements of the pane along.

## A popup above the chart

`addElement` shows an element around the chart and returns its removal. `'top'`
is the row above the chart, for what a trader reads, such as the symbol. `'end'`
is the right end of that row, for buttons. Where the chart is narrower than 640
pixels, as on a phone, `'end'` is the dock: one line at the very bottom, near the
thumb, which can be pushed sideways. Without elements there is no row and no dock.
This one is a button that opens a list of intervals, and it works with a mouse, a finger and the keyboard.
A page has it ready in [`@candlespan/toolbar/interval-menu`](interval-menu.md). There is no button or popup to import, so copy from it what you need:

```ts
import type { ChartModule, ChartState } from '@candlespan/core';

/** A button with the interval of the chart, which opens a list of all that the symbol has. */
export function intervalMenu(): ChartModule {
  return {
    name: 'interval-menu',
    attach({ addElement, text, update, watch }) {
      let state: ChartState;
      const menu = document.createElement('div');
      const button = menu.appendChild(document.createElement('button'));
      const popup = menu.appendChild(document.createElement('div'));
      const control = {
        all: 'revert', // first: the page may have rules for every button
        padding: '0 10px',
        font: 'inherit',
        color: 'inherit',
        background: 'transparent',
        minHeight: matchMedia('(any-pointer: coarse)').matches ? '36px' : '28px', // room for a finger
        borderRadius: 'var(--candlespan-radius)',
      };
      button.type = 'button'; // or it would send a form around the chart
      Object.assign(button.style, control, { border: '1px solid var(--candlespan-input)' });
      Object.assign(popup.style, {
        position: 'absolute',
        top: 'var(--candlespan-popup-top)', // down from the row, up from the dock
        bottom: 'var(--candlespan-popup-bottom)',
        maxHeight: 'var(--candlespan-height)',
        boxSizing: 'border-box',
        overflow: 'auto',
        padding: '4px',
        background: 'var(--candlespan-popover)',
        border: '1px solid var(--candlespan-border)',
        borderRadius: 'var(--candlespan-radius)',
      });

      const closeOutside = (event: Event) => {
        if (!event.composedPath().includes(menu)) close();
      };
      // In a frame this is all that is heard of a press on the page around it, and the focus has to stay there.
      const closeFrame = () => {
        if (self !== top) close(false);
      };
      const close = (takesFocus = true) => {
        // Before the popup goes, or the focus would be nowhere.
        if (takesFocus && popup.matches(':focus-within')) button.focus();
        popup.style.display = 'none';
        button.setAttribute('aria-expanded', 'false');
        removeEventListener('pointerdown', closeOutside, true);
        removeEventListener('blur', closeFrame);
      };
      const open = () => {
        const { info, interval: current } = state;
        if (!info) return; // the symbol is still loading
        const items = info.intervals.map((interval) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.textContent = interval;
          item.setAttribute('aria-current', String(interval === current));
          const background = interval === current ? 'var(--candlespan-accent)' : 'transparent';
          Object.assign(item.style, control, { border: 'none', background });
          item.onclick = () => {
            close();
            update({ interval });
          };
          return item;
        });
        popup.replaceChildren(...items);
        popup.style.display = 'grid';
        const left = button.getBoundingClientRect().left - popup.offsetParent!.getBoundingClientRect().left;
        popup.style.left = `min(${left}px, 100% - ${popup.offsetWidth}px)`;
        button.setAttribute('aria-expanded', 'true');
        addEventListener('pointerdown', closeOutside, true);
        addEventListener('blur', closeFrame);
        items[Math.max(0, info.intervals.indexOf(current))]?.focus();
      };

      button.onclick = () => (popup.style.display === 'none' ? open() : close());
      menu.onkeydown = (event) => {
        const isOpen = popup.style.display !== 'none';
        if (event.key === 'Enter' && event.repeat) event.preventDefault(); // a held Enter would press the next button too
        if (event.key !== 'Escape' || !isOpen) return;
        event.preventDefault(); // the same Escape could close the dialog that the chart is in
        event.stopPropagation();
        close();
      };
      menu.addEventListener('focusout', ({ relatedTarget }) => {
        if (relatedTarget && !menu.contains(relatedTarget as Node)) close();
      });
      close();

      watch((next) => {
        if (next.info !== state?.info) close(); // another symbol has other intervals
        state = next;
        button.textContent = next.interval;
        button.setAttribute('aria-label', text('Interval: {interval}', { interval: next.interval }));
      });
      addElement('end', menu);
      return close; // takes the listeners off the window
    },
  };
}
```

The row, the dock and the chart have the colors of [`theme.controls`](theme-and-language.md)
as custom properties, so your elements fit every theme and change with it:

| Property                                                  | For                                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------------- |
| `--candlespan-popover`                                    | Background of a popup                                                  |
| `--candlespan-border`                                     | Border of a popup                                                      |
| `--candlespan-input`                                      | Border of a field or a button                                          |
| `--candlespan-accent`                                     | Behind what is hovered or chosen                                       |
| `--candlespan-accent-foreground`                          | Text and icon of a button that is hovered or open                      |
| `--candlespan-primary`, `--candlespan-primary-foreground` | The main button, and what stands on it                                 |
| `--candlespan-muted-foreground`                           | Secondary text                                                         |
| `--candlespan-ring`, `--candlespan-halo`                  | Border of a control with the focus, and what is around it              |
| `--candlespan-destructive`                                | A wrong value                                                          |
| `--candlespan-radius`                                     | Corners                                                                |
| `--candlespan-height`                                     | Only in the row and the dock, and not a color: the height of the chart |
| `--candlespan-popup-top`, `--candlespan-popup-bottom`     | Only there too: `top` and `bottom` of a popup that opens from it       |

- The row and the dock have a `position`, so a popup with `position: absolute` and the two properties above opens right below the row or right above the dock, as long as no element of yours in between has a `position` too. One that has would also be cut off by the dock, because that scrolls. With `max-height: var(--candlespan-height)` and `box-sizing: border-box` it ends inside the chart. That matters, because the page may cut off what is outside.
- The row takes its height from the chart. An element that comes and goes in a row that is empty without it, such as the field of `level`, makes the chart jump each time. If that is in the way, keep something in the row, such as the button of this menu.
- Give the focus back to what has opened the popup. An element that leaves the row while the focus is in it gives the focus to the chart.
- A chart that gets wider or narrower than 640 pixels, as when a phone is turned, moves the elements between the row and the dock. The focus stays where it was, but an `iframe` loads again.
- Buttons in the dock should be 44 pixels high for the thumb, as those of the chart are there.
- Keys and presses in the row and the dock never reach the chart.
- A module can have [taken every press](#take-every-press-for-a-while) while your popup is open. Set `aria-expanded` on its button and close it at `pointerdown`, as above: then the press that closes it sets no point. And call `preventDefault()` for an Escape that you use, or it also ends what that module does.
- Real `<button>` and `<input>` elements bring the keyboard and screen readers along. The CSS of the page reaches them too, so begin with `all: 'revert'`, as `control` above does, and set every property that matters to you.

## Beside the chart

`addElement('side', element)` shows an element on the right of the chart, which
gets narrower. Where both together have less than 640 pixels, as on a phone, the
element stands below the chart, which gets lower. This one is a field for notes:

```ts
import type { ChartModule } from '@candlespan/core';

/** A field beside the chart for notes. Each symbol has its own. */
export function notes(): ChartModule {
  return {
    name: 'notes',
    attach({ addElement, text, watch }) {
      const written = new Map<string, string>();
      let symbol: string;
      const field = document.createElement('textarea');
      Object.assign(field.style, {
        display: 'block',
        boxSizing: 'border-box',
        width: '100%', // below the chart
        minWidth: '240px', // beside it
        height: '100%', // beside the chart
        minHeight: '120px', // below it
        padding: '8px',
        resize: 'none',
        font: 'inherit',
        color: 'inherit',
        background: 'transparent',
        border: '1px solid var(--candlespan-border)',
      });
      field.oninput = () => written.set(symbol, field.value);
      watch((state) => {
        if (state.symbol !== symbol) field.value = written.get(state.symbol) ?? '';
        symbol = state.symbol;
        field.setAttribute('aria-label', text('Notes about {symbol}', { symbol }));
      });
      addElement('side', field);
    },
  };
}
```

- Beside the chart the place is as high as the chart and as wide as its content, up to half of the whole width. Below, it is as wide as the chart and as high as its content, up to 60% of the whole height. What does not fit scrolls.
- Where scrollbars take room, as on Windows, the place beside the chart is wider than its content by one scrollbar, also when nothing scrolls. So your element keeps its width, and a scrollbar never covers it.
- When the width goes over the border, the element stays in the page and keeps its focus, and what is typed into it.
- The element that came last stands on top, whatever the order of the modules is. So what a trader has just opened is never below something else.
- The place has the font, the language and the [custom properties](#a-popup-above-the-chart) of the chart, except `--candlespan-height`. Size, border, `role` and name are up to your element.
- As in the row above the chart, keys and presses never reach the chart, and an element that leaves while the focus is in it gives the focus to the chart.

## Follow and change the chart

`watch(listener)` calls the listener at once and after every change of the
[state](options.md#state): symbol, interval, status, theme, language. Prices are
not part of it. `update({ symbol, interval })` changes the chart, as in the
interval menu above. Both in one call are one load.

`watchReadout(listener)` does the same for what the chart shows: the bar under the
crosshair or the last one, its prices as texts, and the rows of all modules. It gets
the same as [`onReadout`](options.md#what-the-chart-shows), `null` for nothing.

If your module changes the symbol or the interval itself, the order matters:

- **Set your own variables first, call `update` last.** `update` calls the listeners of `watch` before it returns, so they would still see your old variables.
- **Inside of a listener it is the other way round.** There `update` returns first, and your listener is called again with the new state after it has returned. The state that you hold is old by then, so do nothing more with it.
- **With another symbol or interval the state comes before the bars.** When the listener hears of it, `update` of your layer has not run for the new bars, and what the layer has calculated is about the old ones. The chart does not draw that any more, but an element of yours would go on showing it. So clear it when `status` is `'loading'`. After a reload or with another datafeed it is the other way round: `update` of your layer runs with the new bars, then the listener is called, and then the chart draws once more.
- Compare before you call `update` in a listener. Two modules that keep changing the symbol back and forth would never end, and the chart stops listening to one of them after 100 rounds.
- In `attach`, `update` replaces what the page has asked for before anything is loaded, if the page lists the module directly. One that is [loaded later](#load-it-later) changes the chart after the first load has begun. The page hears of it through `onChange`.

What you begin for a symbol has to end with it. `scope()` returns an object with
an `AbortSignal` for that. This module loads a headline when the trader presses
its button:

```ts
import type { ChartModule } from '@candlespan/core';

/** A button above the chart that loads the newest headline about the symbol and shows it. */
export function news(): ChartModule {
  return {
    name: 'news',
    attach({ addElement, reportError, scope, text, watch }) {
      let symbol: string;
      let headline: string | undefined;
      const button = document.createElement('button');
      button.type = 'button';
      const show = () => (button.textContent = headline ?? text('News'));
      watch((state) => {
        if (state.symbol !== symbol) headline = undefined;
        symbol = state.symbol;
        show(); // also for a new language
      });
      button.onclick = async () => {
        const { signal } = scope();
        try {
          const response = await fetch(`/news?symbol=${encodeURIComponent(symbol)}`, { signal });
          if (!response.ok) throw new Error(`No news: HTTP ${response.status}`);
          headline = await response.text();
          show();
        } catch (error) {
          if (!signal.aborted) reportError(error); // else the trader has gone on to another symbol
        }
      };
      addElement('top', button);
    },
  };
}
```

- The signal aborts when the chart gets another symbol, before `watch` tells of it, and when the chart is destroyed. Another interval, a reload and another datafeed leave it alone. All modules of a chart get the same one.
- Call `scope()` when something begins and do not keep what it returns: for the next symbol it returns another one, also inside of an `abort` listener.
- Do not change the list of modules in an `abort` listener. `watch` would tell a module that starts there the old symbol, while its `scope()` already belongs to the new one.
- The signal belongs to the symbol, so it does not abort when only your module leaves. End what must stop with your module in its [cleanup](#clean-up). After that `scope()` returns a signal that is aborted already.

`show(places, { from, to, low, high })` brings times and prices into the plot, and
`show(places, 'latest')` the last bar. `places` comes from `@candlespan/core/places`, so a page
without such a module does not load it. The promise is true once a frame shows the times:

```ts
import type { ModuleChart } from '@candlespan/core';
import { places } from '@candlespan/core/places';

/** Brings a trade into the picture. Where it closed is optional. */
export async function showTrade({ show, notice, text }: ModuleChart, opened: number, price: number, closed?: number) {
  const isShown = await show(places, { from: opened, to: closed, low: price });
  if (!isShown) notice(text('Too far back'));
}
```

- What is in the plot already stays where it is. The rest comes to the middle with the zoom of now, and the bars get narrower only if it does not fit.
- `low` and `high` come with the frame after that. Where a trader cannot scale the prices, as with `priceAxis: false` or `input: false`, they change nothing, and the promise is true without them.
- A time after the last bar stands at the last bar if no layer has `future`. The promise is true then too.
- In a chart that is hidden from the start the promise waits until the chart is seen.
- For a time before the first bar it loads older ones, up to 5 pages or as many as `pages` says. `navigation` and the drawings do it this way.
- With `fills: true` the times take the whole plot instead, in both directions of the zoom, and `rightBars` places stay empty after the last bar. That is how [`view`](view.md) shows a range. If the range is too long for the smallest zoom, it shows the end of it, and the promise is `false`.
- In all other cases `false` means that nothing has moved. The bars do not reach back so far, or while they loaded somebody has moved the chart, called `show` again, or chosen another symbol or interval. The chart never moves away from under a trader.

`setTheme(theme)` and `setLanguage(language)` do the same as the modules
[theme and language](theme-and-language.md), until your module leaves. A theme that
cannot be painted is a failure of your module. If you get themes from others, ask
`checkTheme(theme)` first: it throws for such a one, and the chart keeps its look.

## Another symbol

`loadSymbol` loads a symbol beside that of the chart, in the same interval and with
live prices. This module writes the price of an index into the legend, at the bar
under the crosshair:

```ts
import type { ChartModule } from '@candlespan/core';
import { legendRows } from '@candlespan/core/legend-rows';
import { otherSymbols, pricesAt } from '@candlespan/core/other-symbols';

/** The price of another symbol in the legend. */
export function otherPrice(symbol = 'SPX'): ChartModule {
  return {
    name: 'otherPrice',
    attach({ loadSymbol, main }) {
      const other = loadSymbol(otherSymbols, symbol);
      let priceAt: ReturnType<typeof pricesAt> = () => null;
      main.addLayer({
        update({ bars, interval, symbol: { timezone } }) {
          priceAt = pricesAt(bars, other.bars, { interval, timezone });
        },
        draw() {},
        legend: legendRows((index) => {
          const price = priceAt(index);
          return {
            label: other.info?.name ?? symbol,
            values: price === null ? [] : [{ text: other.format(price), color: '#3b82f6' }],
          };
        }),
      });
    },
  };
}
```

| `loadSymbol` returns        |                                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `info`                      | Its [`SymbolInfo`](datafeed.md), `null` until it is known.                                                  |
| `bars`                      | Frozen, and the same list during a frame. Empty while it loads after a change of the interval.              |
| `status`, `message`, `live` | As in the [state](options.md#state) of a chart, but of this symbol.                                         |
| `missing`                   | `'loading'` or `'failed'` while it has no bars for a part of the picture. A failed page is asked for again. |
| `format(price)`             | A price as a text, by its own tick size and in the language of the chart.                                   |
| `reload(datafeed)`          | Loads again behind the old bars.                                                                            |
| `remove()`                  | Ends its subscription. The end of your module does it too.                                                  |

- **Take a price from `pricesAt`, and never by index.** Another market has other hours and other holidays, so bar 100 of one is not bar 100 of the other. `pricesAt` gives the last price that was known when the bar of the chart opened, and for the last bar, while it is open, the newest one. Days, weeks and months belong together by their date. It is `null` before the first bar of the other symbol, and after its last one if it is no longer traded.
- After each change of the symbol `update` is called for the layers of your module, also if the bars of the chart are the same. No other module hears of it. `state` and `onChange` of the chart never tell anything of another symbol.
- The chart asks for its own symbol first. Older bars come by themselves as far as the trader scrolls back.
- Its errors go to `onError`, with the name of your module and of the symbol.
- `otherSymbols` adds 5 kB to the page. A chart without such a module does not load it.

The second argument is the symbol, the third one its datafeed. `chart.datafeed()`
returns that of the chart, which the page can change at any time:

| The page changes                               | A symbol without a datafeed                                                                                                                                                                          | One with a datafeed |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| the symbol or the interval                     | stays with the datafeed that it has                                                                                                                                                                  | the same            |
| the datafeed, for example after a new login    | loads again from the new one                                                                                                                                                                         | nothing             |
| datafeed and symbol, before the bars are there | has failed and has no prices, and `onError` gets a `module-error`: the same name can be another company at the new one. `reload()` loads it from there, and if the chart goes back it is there again | nothing             |
| `chart.reload()`                               | loads again                                                                                                                                                                                          | loads again         |

`reload(datafeed)` gives it one of its own from then on.

### A line of another symbol

An index at 5,400 and a share at 180 do not fit on one axis, but what both have
gained does. A layer with `other` tells the chart its prices, and the chart puts each
one where its percentage stands:

```ts
import type { ChartModule, OtherPrices } from '@candlespan/core';
import { otherSymbols, pricesAt } from '@candlespan/core/other-symbols';

/** Another symbol as a line, by what it has gained since the first visible bar. */
export function indexLine(symbol = 'SPX', color = '#f59e0b'): ChartModule {
  return {
    name: 'indexLine',
    attach({ loadSymbol, main }) {
      const index = loadSymbol(otherSymbols, symbol);
      let priceAt: OtherPrices['price'] = () => null;
      main.addLayer({
        other: { symbol: index, price: (bar) => priceAt(bar), color },
        update({ bars, interval, symbol: { timezone } }) {
          priceAt = pricesAt(bars, index.bars, { interval, timezone });
        },
        draw(painter, { from, to, x, y }) {
          const points: number[] = [];
          for (let bar = from; bar <= to; bar++) points.push(x(bar), y(priceAt(bar) ?? NaN));
          painter.line(points, 2, color);
        },
      });
    },
  };
}
```

- **Everything in this layer is in real prices of its symbol**: `y` and `value` of the frame, `value` of a pointer, `range` and `axisLabel`. Never calculate a percentage yourself. You could count from another bar than the axis does.
- As long as such a layer is in the main pane, the axis writes percentages, or an index if one was chosen, and [`state.priceLabels`](options.md#state) is `'percent'` or `'index'`. Both count from the close of the same bar: the first visible one at which both have a price, or that of the picked day.
- The range of the pane has room for the whole line. `range` is only for what your layer draws beside it.
- `draw` and `hit` are not called while nobody can say where the prices stand: older bars of the symbol are still missing in the view, it has no price in view, or its price was at or below 0 where the percentages begin. `update` goes on.
- `price` is asked once for each visible bar in a frame. `null` is no price, and so is everything that is no finite number.
- `color` gives it a tag on the axis, with the percentage, or in a pane of your own with the price. The tag is gray while its prices are not live.
- With a `legend` made by `legendRows` the chart writes the row for you: the name, percentage and price at the crosshair, the day of a price from another day, and what is wrong or missing. What you return is added to it: your `values` stand behind, and your `actions` are its buttons. If you return `null` the row is only there while something is wrong or missing.
- `symbol` has to come from `loadSymbol` of the same module, and `other` is read once, when the layer is added. For another symbol add another layer.
- In a pane of your own `other` changes nothing but the range: the axis there has real prices.

## Settings of a trader

What a trader can change in your module goes into a table, `settings`. The chart
checks each value, keeps it while your module is replaced or fails, and knows what is
the choice of the trader and what is the default of the page:

```ts
import type { ChartModule, ModuleSettings } from '@candlespan/core';

interface Settings {
  width: number;
  line: 'solid' | 'dashed';
  prices: readonly number[];
}
interface Api {
  set: ModuleSettings<Settings>['set'];
  update: ModuleSettings<Settings>['setDefaults'];
  add(price: number): void;
}

/** Lines at prices that the trader chooses. */
export function levels(options: { width?: number } = {}): ChartModule<'acmeLevels', Api, Settings> {
  return {
    name: 'acmeLevels',
    settings: {
      width: { type: 'number', label: 'Width', default: options.width ?? 1, min: 0.5, max: 10, home: 'person' },
      line: { type: 'choice', label: 'Line', options: ['solid', 'dashed'], default: 'solid' },
      prices: {
        default: [],
        read(value) {
          if (Array.isArray(value) && value.every(Number.isFinite)) return value;
          throw new TypeError('needs a list of numbers');
        },
      },
    },
    attach({ main, settings, redraw }) {
      main.addLayer({
        draw(painter, { width, y, theme }) {
          const { line, prices, width: thickness } = settings.now;
          const step = line === 'solid' ? width : 8;
          for (const price of prices) {
            for (let x = 0; x < width; x += step * 2) {
              painter.line([x, y(price), Math.min(x + step, width), y(price)], thickness, theme.text);
            }
          }
        },
      });
      settings.watch(redraw);
      return {
        api: {
          set: settings.set,
          update: settings.setDefaults,
          add: (price) => settings.set({ prices: [...settings.now.prices, price] }),
        },
      };
    },
  };
}
```

| `chart.settings`       |                                                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `now`                  | What counts: the value of the trader, or else that of the page. The same object until something changes.                                                               |
| `from`                 | Where each value comes from: `'page'`, `'layout'` or `'person'`.                                                                                                       |
| `fixed`                | The names that the page has taken from the trader with [`fixed`](options.md#change-them-later). `set` throws for them, so leave out their buttons and fields.          |
| `opened`               | How often the page has opened another layout with `chart.open`. If you offer an undo, end it when this changes, or it puts a value of the old layout into the new one. |
| `watch(listener)`      | Calls it now and after every change, whoever made it.                                                                                                                  |
| `set(changes, home)`   | For the trader. `undefined` takes a value back, as a button "Default". What does not fit throws, and then nothing has changed.                                         |
| `setDefaults(changes)` | For the page, in this chart. What the trader has set stays.                                                                                                            |

- **A button of your own acts for the trader, so it calls `set`. `update` is what the page wants as a default, and does nothing for a trader who has already chosen.** Offer both in your API, under these names.
- A field has the `type` `number`, `integer`, `percent` for a share (0.2 is shown as 20%), `color`, `switch`, `choice`, `text` or `source`, a `label` and a `default`. Labels are English and [translated](#texts-and-translations).
- `home` says where a choice belongs: `'layout'`, the default, or `'person'` for what is the same in all charts of a trader.
- **The name of a module and of a setting never change,** because they are stored for years. A new meaning is a new name. Put the name of your company into that of the module: a second module with the same name and a table fails.
- `read` is for what no field can show, such as a list. It gets what was stored, maybe by a newer version, and returns what you can use, or throws the reason. Then the default counts, `onError` hears of it, and what was stored stays.
- `read` judges only the shape of a value, never what is on offer just now: it is asked once for each stored value. But a value that your code cannot draw has to be refused here, or it breaks the module in every new chart.
- Give the entries of a list a `key` that stays. `read` leaves out the ones that it does not know, and the chart keeps those at their place. Return the others as they came, so that a field of a newer version is still there when you write `{ ...entry, color }`.
- The chart hands all of it to the page, which [saves it](saving.md) and gives it to the next chart.

## Over the options of the chart

`setOptions(over)` lays something over the options of the page, for example what a
trader wants. `null` takes it back, and so does the end of your module. This button
turns the grid off and on:

```ts
import type { ChartModule } from '@candlespan/core';

/** A button above the chart for its grid. */
export function gridButton(): ChartModule {
  return {
    name: 'acmeGrid',
    attach({ addElement, setOptions, text, watch }) {
      const button = document.createElement('button');
      button.type = 'button';
      let isOff = false;
      const show = () => button.setAttribute('aria-pressed', String(!isOff));
      watch(() => (button.textContent = text('Grid')));
      show();
      button.onclick = () => {
        isOff = !isOff;
        setOptions(isOff ? { grid: false } : null);
        show();
      };
      addElement('top', button);
    },
  };
}
```

| `setOptions`        |                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `grid`              | `false`: no lines. `true`: the lines of the page, and both if it has none.                                                                        |
| `prices`, `modules` | The two parts of the [legend](options.md#look-and-input), each by itself. `true` also counts over `legend: false`, and then shows only this part. |
| `up`, `down`        | In place of the two colors of the theme: in candles, volume, legend and every module that reads the theme.                                        |
| `timezone`          | An IANA name, or `'exchange'` for the one of the symbol. While it is another clock than that of the page, the legend names it.                    |

- What is missing or `undefined` is as the page has it.
- **The last module in the list counts, with its whole object.** What another one has set for a field that is missing there does not count.
- A value that is not valid, such as a color that cannot be painted, is a failure of your module.
- `watchOptions(listener)` calls the listener at once and after every change of what the page has for these six, together with its `theme`. Both are without what modules have set. To have other colors on a light theme than on a dark one, call `setOptions` in this listener: the chart shows both in the same frame.

## A form for the settings of all modules

`chartSettings` has one. For one of your own,
`whole.settings.watchTables(listener)` tells which modules with fields there are, now
and whenever one comes or goes:

```ts
import type { ChartModule } from '@candlespan/core';

/** A line for each switch of each module, in an element of the page. */
export const switches = (place: HTMLElement): ChartModule<'switches'> => ({
  name: 'switches',
  attach({ text, whole }) {
    whole.settings.watchTables((tables) => {
      place.replaceChildren();
      for (const { fields, settings, title } of tables) {
        for (const [key, field] of Object.entries(fields)) {
          if (field.type !== 'switch' || settings.fixed.includes(key)) continue;
          const button = place.appendChild(document.createElement('button'));
          button.textContent = `${text(title)}: ${text(field.label)}`;
          button.onclick = () => settings.set({ [key]: !settings.now[key] });
        }
      }
    });
  },
});
```

## Several charts at once

One object in the `modules` of several charts gets an `attach` call from each, so it can
connect them. `linked` is made of these. `link` comes from
`chart.link(links)` with `links` of `@candlespan/core/links`, so a page without such a module
does not load it:

|                                         |                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `whole.hold(run)`                       | Changes several charts in `run`. `onChange` of each is called after that, once.                                                                                                                                                                                                                                                                                                                                             |
| `whole.afterHold(run)`                  | Calls it at once, or after the outermost `hold`, also if that threw. For what you tell the page yourself. Not called once your module has left, except for what its cleanup has asked for.                                                                                                                                                                                                                                  |
| `whole.isTelling`                       | A page hears of a change right now. Pass on nothing that it changes meanwhile.                                                                                                                                                                                                                                                                                                                                              |
| `whole.saving`                          | All that a trader has set in the chart: `now`, `open(saved)`, and `watch(listener, isNew)` in place of `onSave` of the page. Of several modules that watch, the last one is told, and when it leaves the one before it. `isNew` says whether the trader has nothing saved yet that a change of this chart would go into. While it returns `undefined`, or is missing, nothing comes to the chart that is only for new ones. |
| `link.watchUse(listener)`               | Somebody works on this chart: a press, an input, or a key that did something. The listener returns what is to be done. It runs at once, but for a key only when it is known to have done something, and another chart can have been pressed by then.                                                                                                                                                                        |
| `link.mark(true)`                       | A frame around the chart.                                                                                                                                                                                                                                                                                                                                                                                                   |
| `link.placeRow(element, isShown)`       | The row and the dock stand in an element of the page. `null`: back to the chart.                                                                                                                                                                                                                                                                                                                                            |
| `link.crosshair.watch(listener)`        | Which bar the pointer is at, and at what price of the main pane. `null`: nowhere.                                                                                                                                                                                                                                                                                                                                           |
| `link.crosshair.show({ index, price })` | Shows it here for another chart, until `null`. Other modules do not see it. With `price: null` it is a line at the time alone.                                                                                                                                                                                                                                                                                              |

```ts
import type { ChartModule, WholeChart } from '@candlespan/core';

/** One object for all charts: a symbol that is chosen in one of them goes to all. */
export function sameSymbol(): ChartModule {
  const charts = new Map<(symbol: string) => void, WholeChart>();
  return {
    name: 'sameSymbol',
    attach({ update, watch, whole }) {
      const set = (symbol: string) => update({ symbol });
      charts.set(set, whole);
      watch(({ symbol }) => {
        if (whole.isTelling) return;
        whole.hold(() => [...charts.keys()].forEach((each) => each !== set && each(symbol)));
      });
      return () => void charts.delete(set);
    },
  };
}
```

## The Back key of a phone

`chart.closeTop()` closes the menu, panel or dialog that was opened last, as Escape
does there, and returns false if nothing was open. An element of your module takes
part if it closes with Escape and has `data-candlespan-open`, with the time when it
opened: `element.setAttribute('data-candlespan-open', String(performance.now()))`.

## Texts and translations

Write every text for a trader in English and pass it through `text`. If the page
has a [language](theme-and-language.md) with a translation, the trader sees that.
Otherwise it stays English. Values go into braces:
`text('Interval: {interval}', { interval })`. There are no plural rules, so choose
words that need none: `Matches: 3` and not `3 matches`.

- In `legend` a call of `text` is always up to date. What you write into an element belongs into a `watch` listener, which is called for a new language too.
- Write numbers with `main.format`, `pane.format` or an `Intl.NumberFormat` for `state.language.locale`. Make that in the `watch` listener, because making one is slow.
- Times are Unix milliseconds UTC. To write an hour or a date, or to find where a day or a session begins, use an `Intl.DateTimeFormat` with the time zone of the exchange: `state.info.timezone`, or `symbol.timezone` in `update` of a layer. Bars of a day and longer are at midnight UTC of the trading day, so those need `timeZone: 'UTC'`. The time axis can be on another clock, which the page or the trader has chosen: `state.timezone` is the one that it shows.

List your texts in the readme of your package. If you ship translations, give them
an entry point of their own, such as `candlespan-module-high-low/pl`: a page needs
them at the start, and from the main entry they would bring the whole module along.
The page adds them to its language:

```ts
import { language } from '@candlespan/core/i18n';
import { pl } from '@candlespan/core/i18n/pl';

const texts = { 'High/Low': 'Maks./min.', 'Interval: {interval}': 'Interwał: {interval}' };

export const polish = language(pl, { texts });
```

## An API with types

What `attach` returns as `api` is there for the page as `chart.modules.<name>`:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { highLow } from 'candlespan-module-high-low';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [highLow({ length: 50 })],
  });
  chart.modules.highLow?.update({ length: 20 });
  return chart;
}
```

- The type is `ChartModule<'highLow', Api>`: the name, and what the page can call. With a [table of settings](#settings-of-a-trader) it is `ChartModule<'highLow', Api, Settings>`. With an `Api` in it `attach` always has to return one. If TypeScript says that yours is not assignable to `NoApi`, the second one is missing. A module without an API is a plain `ChartModule`, and has no key in `chart.modules`. `AnyModule` is for code that handles modules of others.
- The name has to be a literal type. In a class write `readonly name = 'highLow'`. A name that is a JavaScript identifier is easier to use: `modules.highLow`, not `modules['high-low']`.
- A module written directly in the list needs no types. One that a function in the list makes does: `async () => ({ name: 'logo' as const, attach(chart: ModuleChart) { ... } })`.
- **Let the functions check what they get, and throw before anything changes.** The error reaches whoever has called, and the module stays. An error that shows up later, for example a color that nobody can read in `draw`, is a failure: the module is removed.
- Do the same with the options in the call that creates the module. A typo that does nothing is hard to find, so refuse unknown names.
- A color can only be checked in a browser, so do that in `attach` and in your `update`: `CSS.supports('color', color)`. It also takes `inherit` and `var(...)`, which `draw` cannot paint.
- If traders can change your settings, a page wants to keep them. Put them into a [table of settings](#settings-of-a-trader): the chart then stores them with everything else, and you need no `onChange` for it. The [indicators](indicators.md#save-them-for-a-user) do that.
- The built-in modules offer `update(options)` for everything that can be set. Do that too, and a page can change it without a new module. What is left out stays as it is, and `undefined` puts an option back to its default.
- Two modules with the same name cannot both have an API, nor both a table of settings. The later one fails.

## Clean up

When the module leaves the list or the chart is destroyed, everything that you
have added through `chart` disappears: layers, panes, elements, listeners of
`watch`, the theme, the language and the type. For everything else return a function from
`attach`, or `cleanup` next to `api`: timers, requests, connections, listeners on
`window`. The interval menu returns `close` for that.

- Keep everything that changes inside of `attach`. One module can be in several charts at the same time, and in React it can stay longer than the chart.
- After the module has left, all functions of `chart` and of your API do nothing. In the cleanup `update`, `settings.set`, `focus` and `reportError` still work. If the chart itself is destroyed, `update` changes nothing any more, and what you report goes to the console instead of `onError`.
- If `attach` throws, there is no cleanup yet. Start timers and connections at its end.

## When a module fails

If a function throws that the chart calls (`attach`, those of a layer and of what
its `hit` returns, `format`, a listener of `watch` or `settings.watch`, `run`), the chart removes the
module with everything it has added, runs its cleanup and draws the frame again
without it. The candles and the other modules go on. The legend says
`highLow: error`, and `onError` gets the reason as `module-failed`. An async `update`, `draw`, `watch` listener or `run`
that rejects is the same failure. If your `update` aborts the request for the
previous symbol, catch its `AbortError`, or the next change of the symbol removes
the module. [Use modules](using-modules.md#when-one-fails) shows a failure from
the side of the page.

- What throws in other listeners, timers and promises of your own never reaches the chart. Catch it and call `reportError(error)`: `onError` gets it as `module-error`, and the module goes on. Use that for everything a trader can live with, such as a list that could not be saved.
- If a trader has to know about a problem, call `notice(text('News: not live'))`. The text stands where `volume: error` stands. Unlike a row in the legend it needs no bars and no room: it is there with `legend: false`, while the chart loads and when nothing can be drawn, and a screen reader says it. A module has one notice. Another text replaces it, `null` takes it away, and it goes with the module. The text stays as it is, so set it again in a `watch` listener, which is called for a new language too.
- `attach` cannot be `async`. Start what you need to load, and call `redraw()` when it is there. Or let the page list a function that loads the module.
- `ResizeObserver loop completed with undelivered notifications` is harmless. It can appear when a module with an element above the chart fails during a resize.

## What the page around it expects

- **Nothing happens on import, nor in the call that creates the module.** Both can run on a server, where there is no `window`, no `document` and no `CSS`. Touch them in `attach`.
- **Styles only through `element.style`.** Many trading platforms forbid `<style>` elements and `style` attributes in HTML with a Content Security Policy. No `eval` either.
- **Text only through `textContent`.** The name of a symbol comes from a server. With `innerHTML` it could run code in the page of a broker.
- **A module has full access to the page**, so whoever installs it has to trust you, see [Trust](using-modules.md#trust). Say in your readme what it sends and where to. Take as few dependencies as you can.

Two traps on your own demo page: the element of the chart needs a height, and Vue
must not wrap the chart. Both are in the README under
[Quick start](../README.md#quick-start) and
[Other frameworks](../README.md#other-frameworks).

## Load it later

A page can load your module when the chart is there already:

```ts
import { createChart, type Datafeed } from '@candlespan/core';

export async function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [() => import('candlespan-module-high-low').then(({ highLow }) => highLow({ length: 50 }))],
  });
  const { highLow } = await chart.ready();
  highLow.update({ length: 20 });
}
```

You have to do nothing for that. `attach` may then run when the chart has its
bars, and all the same `watch` tells you the state at once and `update` of your
layer runs before the first `draw`. An element above or beside the chart makes the
chart smaller at that moment, so say in your readme that a page should list your
module directly if it has one.

## Test it

Test it in a real browser, for example with Playwright. A chart does not say where
a bar or a price stands in its picture, so put a second module next to yours that
does:

```ts
import type { ChartModule, Frame } from '@candlespan/core';

/** For tests: `chart.modules.probe.frame` is the last picture. A price stands at `frame.y(price)`. */
export function probe(): ChartModule<'probe', { readonly frame: Frame | undefined }> {
  return {
    name: 'probe',
    attach({ main }) {
      let last: Frame | undefined;
      main.addLayer({
        draw(_painter, frame) {
          last = frame;
        },
      });
      return {
        api: {
          get frame() {
            return last;
          },
        },
      };
    },
  };
}
```

Then compare the pixels of a screenshot with it. Label and values of a row in the
legend are elements of their own, so read them with
`toHaveText('High/Low 20 110.00 80.00', { useInnerText: true })`. These questions fit
most modules:

- Is the line at the right price, and is the number in the legend the same?
- Does it follow a live bar, and a new bar?
- Is nothing of the old symbol left while a new one loads?
- Does it show nothing while too few bars are loaded, and the right value after that?
- Do its options work while it runs, and does a wrong one change nothing?
- Does each of two charts with the same module have its own settings?
- Is the page as before when the module has left?

## Publish it

What keeps modules easy to find and to combine:

- **Name:** `candlespan-module-*`, for example `candlespan-module-high-low`, or `@you/candlespan-module-high-low`.
- **Keyword:** `candlespan-module`, so that a search on npm finds all of them.
- **`@candlespan/core` is a peer dependency.** With a normal one a page could get a second copy of it. Write the versions that you have tested. As long as the API is experimental, `*` promises too much.
- **ESM with types,** through `exports`. A bundler in the page does the rest, so do not minify and do not bundle candlespan in.
- **`"sideEffects": false`,** which lets a bundler drop what a page does not use. It is a promise that nothing happens on import.

The `package.json` [above](#start) has all of that. Two files are missing: a
`README.md` with the options, the texts and what the module sends, and a
`LICENSE`. npm packs both by itself. `npm pack` builds the module and lists what
is in the package: `dist`, the readme, the license and `package.json`. Try that
file in an app before you run `npm publish`:

```sh
npm install ../candlespan-module-high-low/candlespan-module-high-low-0.1.0.tgz
```
