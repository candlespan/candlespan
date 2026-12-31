# Drawings

Lets a trader draw on the chart, with a mouse and with a finger.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import {
  arrow,
  arrowDown,
  arrowUp,
  brush,
  callout,
  channel,
  cyclicLines,
  curve,
  drawings,
  ellipse,
  elliottCorrection,
  elliottImpulse,
  fibonacci,
  fibonacciChannel,
  fibonacciExtension,
  fibonacciFan,
  fibonacciTimeZones,
  headAndShoulders,
  horizontalLine,
  horizontalRay,
  longPosition,
  measure,
  path,
  pitchfork,
  priceLabel,
  ray,
  rectangle,
  regressionChannel,
  shortPosition,
  text,
  timeRange,
  trendLine,
  triangle,
  verticalLine,
  xabcd,
} from '@candlespan/drawings';
import { localSaved } from '@candlespan/core/storage';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const { saved, save, moved } = localSaved('person-1', 'main');
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    saved,
    onSave: save,
    onChange: moved,
    modules: [
      drawings({
        available: [
          trendLine,
          horizontalLine,
          verticalLine,
          ray,
          horizontalRay,
          arrow,
          channel,
          regressionChannel,
          cyclicLines,
          fibonacci,
          fibonacciExtension,
          fibonacciChannel,
          fibonacciFan,
          fibonacciTimeZones,
          pitchfork,
          rectangle,
          triangle,
          ellipse,
          timeRange,
          path,
          curve,
          brush,
          xabcd,
          headAndShoulders,
          elliottImpulse,
          elliottCorrection,
          longPosition,
          shortPosition,
          measure,
          text,
          callout,
          priceLabel,
          arrowUp,
          arrowDown,
        ],
      }),
    ],
  });
  chart.modules.drawings?.use('trend-line'); // what the menu does
}
```

A bar with the tools stands left of the chart. Your page loads only the tools that you import.

| Tool                 |                                                                                                                                                                                                                                                                |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trendLine`          | From one place to another.                                                                                                                                                                                                                                     |
| `ray`                | A trend line that goes on to the right.                                                                                                                                                                                                                        |
| `arrow`              | To a place, with a head at its end and words on it.                                                                                                                                                                                                            |
| `horizontalLine`     | One price, on every interval, with the price at its right end.                                                                                                                                                                                                 |
| `horizontalRay`      | A horizontal line that begins at a bar.                                                                                                                                                                                                                        |
| `verticalLine`       | One moment, at every price.                                                                                                                                                                                                                                    |
| `channel`            | A line, and one beside it that always goes the same way. The third point gives the width.                                                                                                                                                                      |
| `regressionChannel`  | The straight line of least squares through the closes from one bar to another, and a line on both sides of it, 2 standard deviations away or as many as the trader wants. It follows its bars: a new or a corrected price moves it. It can go on to the right. |
| `cyclicLines`        | Vertical lines that are always as far apart as the two points, from the first one on. On a chart that shows a long time only every second or fourth one is drawn.                                                                                              |
| `rectangle`          | Between two corners, with its inside below the candles. As a zone of supply or demand it can go on to the right or to both sides, and have words and a line in the middle of its prices.                                                                       |
| `triangle`           | Between three corners, with its inside below the candles.                                                                                                                                                                                                      |
| `ellipse`            | In the box between two corners. The curve goes through the middle of each side, and it can be taken at all four corners.                                                                                                                                       |
| `timeRange`          | All prices between two moments, such as a session or the hours around some news.                                                                                                                                                                               |
| `path`               | A line from point to point, from 2 up to 100 of them. A double click or the button "Finish" ends it.                                                                                                                                                           |
| `curve`              | A bent line between the first two points. The third one is its middle.                                                                                                                                                                                         |
| `brush`              | A line by hand, in one drag, with a mouse or a finger. It stands where it was drawn, also between two bars, without the magnet.                                                                                                                                |
| `fibonacci`          | How far a move has gone back: 0, 0.236, 0.382, 0.5, 0.618, 0.786 and 1, or levels of the trader's own, each with its price. Draw it from where the move began to where it ended.                                                                               |
| `fibonacciExtension` | How far the next move could go. The first two points are a move, and the third one is where the way back ended: 0, 0.618, 1, 1.272, 1.618 and 2.618 of the move from there, or levels of the trader's own.                                                     |
| `fibonacciChannel`   | Lines beside the one between the first two points, at 0, 0.236, 0.382, 0.5, 0.618, 0.786, 1 and 1.618 of the way to the third one, or at levels of the trader's own.                                                                                           |
| `fibonacciFan`       | Lines from where a move began, through 0.236, 0.382, 0.5, 0.618 and 0.786 of its way back at the time when it ended, or through levels of the trader's own.                                                                                                    |
| `fibonacciTimeZones` | Vertical lines at 0, 1, 2, 3, 5, 8, 13 and so on up to 144, or at numbers of the trader's own. The first point is 0, and the second one is 1.                                                                                                                  |
| `pitchfork`          | A line from the first point through the middle between the other two, and one beside it through each of these. They go on beyond the picture.                                                                                                                  |
| `longPosition`       | A trade that is planned: the entry, the target and the stop. It has the change in percent to both, unless the entry is 0 or less, and the reward for a risk of 1. The ratio is left out unless the target and the stop are on their own sides of the entry.    |
| `shortPosition`      | The same for a price that goes down.                                                                                                                                                                                                                           |
| `xabcd`              | Five points of a harmonic pattern, with the ratios of its legs: AB to XA, BC to AB, CD to BC, and AD to XA. It does not say whether they fit a pattern with a name.                                                                                            |
| `headAndShoulders`   | Seven points, with the names of the shoulders and of the head, and the neckline through the two points between them. It can stand upside down.                                                                                                                 |
| `elliottImpulse`     | Six points, with 1 to 5 at the ends of the waves.                                                                                                                                                                                                              |
| `elliottCorrection`  | Four points, with A, B and C at the ends of the waves.                                                                                                                                                                                                         |
| `measure`            | How far the price has gone from one place to another, in percent too, and in how many bars.                                                                                                                                                                    |
| `text`               | Words at a place, in five sizes. The settings open with it, to write them.                                                                                                                                                                                     |
| `callout`            | Words about a place: the first point is the place, and the words stand at the second one, with a line between them. The settings open with it too.                                                                                                             |
| `priceLabel`         | The price of a place, written beside it, in five sizes and with words before it.                                                                                                                                                                               |
| `arrowUp`            | An arrow up to the point, for a place below a bar, with words below it.                                                                                                                                                                                        |
| `arrowDown`          | The same above a bar, down to the point.                                                                                                                                                                                                                       |

The standard deviation of `regressionChannel` is that of the closes from the line, divided by their number. Only
the two bars count, and not how high somebody clicks. On a logarithmic scale the line is bent, because it is straight in prices.

After a tool is picked:

- **mouse:** click where the line begins and where it ends, or press, drag and release. Shift keeps the line level. A tool with one point needs one click, and one with more points a click for each. For a position the name of the point that comes next stands at the top of the chart.
- **a path** has as many points as you like. A double click sets the last one, and so does a second tap or a second Enter at the same place. From the second point on there is also a button "Finish" at the top of the chart, which ends the path at the last point that is set.
- **the brush** draws while the button of the mouse is down, or where one finger goes, and is done when it is let go. Two fingers move the chart. With the keys it is drawn like a path.
- **finger:** tap the two places. For an exact place slide anywhere: the crosshair goes the same way, and the next tap sets the point there. Two fingers move the chart, so a line can be longer than the picture.
- **keys:** the arrows move the crosshair by a bar or a price step, with Shift by ten, and Enter sets a point. A screen reader hears where the crosshair has come to rest, each point and what was drawn. Alt+T picks the trend line, Alt+H the horizontal line, Alt+V the vertical one, Alt+Shift+R the rectangle and Alt+F Fibonacci.
- **Escape**, or the same tool again, ends it.

**The magnet:** a point near the open, high, low or close of its bar takes that
price, and a dot marks it. Ctrl, on a Mac Cmd, turns the magnet off while it is held.

The time axis goes on to the right of the last bar, so a line can end there. A
`≈` stands in front of these times: the chart takes the hours of the weeks that
are loaded, and knows no holidays.

A click or a tap on a line selects it. Then a drag moves it, a drag at one of
its ends moves that end, and Escape puts it back while it is held. A small bar at
the top of the chart has its color, its width, solid or dashed, whether it goes on
beyond its ends, buttons to lock, copy and delete it, and a menu with its settings, "Bring to front",
"Send to back" and "Hide". `Delete`
and `Backspace` delete it too, and the arrow keys move the drawing. A drag on a line that
is not selected moves the chart. A rectangle and an ellipse can be taken at all four corners, and their
inside only selects them. A line of the brush moves as a whole, and a dot marks its two ends.

**The settings** have the exact price, date and time of each point, on the clock of the
time axis, but not of a path, which can have 100 of them. A line of the brush has none either. A time goes to its bar. The lines have a text there, and Fibonacci its levels.
With "Show from" and "Show up to" a drawing is only seen on some intervals, such as a line for 5 minutes that says
nothing on a day, or a line of the week that would only be in the way on one minute. While it is selected it is seen in any case, and the list has it always.
"Use as default" gives its colors, its width and its two limits to every new one of the same tool.

**The bar** stands left of the chart: the tools, then three switches. Tools of one kind share a button, which shows the one that was used last. The narrow arrow beside it opens the list of all of them, and with the keys the right arrow does. A tool with a star in that list has a button of its own at the top of the bar, and on a phone it stands at the top of the menu. "Magnet" can be
turned off, "Keep the tool on" draws one after the other, and "Hide all" leaves only the
selected drawing and those that come after it. Below them are the undo and the list. The arrow at the bottom folds
the bar into a narrow strip, and a press on that brings it back. The keys of the tools
work with a folded bar too. What a trader has chosen there is saved for all charts of
that trader. A chart that is narrower than 640 px, as on a phone, has the tools in a menu in the row of buttons below it.

**The list** has all drawings of the symbol, also those that are hidden or out of the
picture. A press on one selects it and brings it into the plot, with older bars if it needs them. One that is locked can be selected and not moved, and "Delete all" leaves it. One
that is hidden is only seen while it is selected. "Hide all" is for this chart and is not
saved. It hides what is there, so what you draw after it is seen, until you press it again and all come back. "Lock all" locks
all drawings of the symbol, or unlocks them if all are locked, in one step of the undo.

**Undo:** Ctrl+Z, on a Mac Cmd+Z, and with Shift the other way. The two buttons for
it know the last
100 changes of drawings in this symbol, until the page is closed. While a line is being drawn
they take back its last point.

If a module of yours draws something that must not be moved by mistake, mark it as
[`guarded`](modules.md#something-that-can-be-pressed-or-dragged). Then a press near it and a line opens the list of both, and a
drag there moves neither, unless one of them is selected.

## Options

| Option      | Default  |                                                                                                                  |
| ----------- | -------- | ---------------------------------------------------------------------------------------------------------------- |
| `available` |          | What can be drawn, in this order. A drawing of a tool that is missing here is kept and not shown.                |
| `controls`  | `true`   | `false` for a page with buttons of its own.                                                                      |
| `magnet`    | `true`   | `false`: a point is where the pointer is, and Ctrl turns the magnet on while it is held.                         |
| `keyboard`  | `true`   | `false` leaves all keys but Escape to your page.                                                                 |
| `place`     | `'left'` | `'left'`: a bar beside the chart. `'top'`, `'end'` or an element of the page: a menu there, as for every module. |

`chart.modules.drawings.update({ controls: false })` changes them later.

## What is saved

The drawings are part of what [a trader has set](options.md): they belong to the
trader and not to one chart, each with the `id` of its symbol. An end of a line
is a time and a price, never a place in the picture, so a line stands where it
was drawn after a reload, with older bars and in another interval.
[Compare a line before and after a reload](https://candlespan.com/examples/drawings/).

A dotted line says that one of its ends is only about right: it is in the
future, or it was set on a shorter interval and the chart shows days or longer. A drawing with a
slope, such as a trend line, a channel, a pitchfork, an ellipse, a path, a line of the brush or a pattern, that starts before the bars that are loaded loads some more, at
most five pages. It is not drawn as long as one of its bars is missing, because its
slope is not known, and a note at the left edge counts those. Horizontal and vertical lines, rectangles, Fibonacci
levels, positions and texts need no bar at their start.

**After a split** all candles have other prices, and the drawing still stands at the old
ones. The chart never moves it by itself. It compares the opening price of the bar that
was the last one when it was drawn, and more than 3 % outside of what that time has now
means "Prices have changed": at the drawing, in its bar and in the list. "Keep it as it is"
takes that away, as `keepPrices(drawing)` does. Smaller changes, as most dividends make them,
are not found. If that bar is not loaded, the bar of the drawing says that nobody has checked.

**Several charts on one page** show the same drawings at once if you give all of them the same module:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { drawings, trendLine } from '@candlespan/drawings';

export function pair(left: HTMLElement, right: HTMLElement, datafeed: Datafeed) {
  const modules = [drawings({ available: [trendLine] })];
  createChart(left, { symbol: 'DEMO', interval: '1h', datafeed, modules });
  createChart(right, { symbol: 'DEMO', interval: '1D', datafeed, modules });
}
```

Each chart takes back only what was drawn in it. If the other one has changed that
drawing since, it says so and does nothing.

A chart that you add later begins with its own `saved`, and shares every change from then on. With
[`localSaved`](saving.md) for each chart, that is what the others have stored.

`fixed: ['drawings.all']` lets nobody draw, move or delete.

## From code

```ts
import type { DrawingsApi } from '@candlespan/drawings';

export function mark(drawings: DrawingsApi, from: number, to: number) {
  const stop = drawings.watch(() => console.log(drawings.now.tool, drawings.now.selected));
  const range = drawings.add({
    tool: 'trend-line',
    points: [
      { time: from, price: 101.5 },
      { time: to, price: 104 },
    ],
    inputs: { color: '#c47f17', width: 2 },
  });
  return () => {
    stop();
    drawings.remove(range);
  };
}
```

`add` throws until the chart knows its symbol, and `chart.ready()` waits only for the modules. So wait for `info` in
[`onChange`](options.md#state) too:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { drawings, horizontalLine } from '@candlespan/drawings';

export async function showWithLevel(container: HTMLElement, datafeed: Datafeed) {
  let known = () => {};
  const symbolKnown = new Promise<void>((resolve) => (known = resolve));
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [drawings({ available: [horizontalLine] })],
    onChange: ({ info }) => info && known(),
  });
  const apis = await chart.ready();
  await symbolKnown;
  apis.drawings.add({ tool: 'horizontal-line', points: [{ time: Date.now(), price: 104 }] });
}
```

`now` is the same object until something changes. `use`, `select`, `add`, `change`,
`copy`, `toFront`, `toBack`, `remove`, `removeAll`, `lockAll`, `hideAll`, `undo`, `redo` and `finish` do what the buttons and the
keys do. `add` and `copy` return the drawing, and each of the others takes it, or its `key`. `goTo(drawing)` brings a drawing into the plot, as a press in the list does. `edit` opens our settings of a drawing, also for a page with buttons of its own.
`list.open()`, `list.close()` and `list.isOpen` are for our list of all drawings.
`change(drawing, { locked: true })` locks one, `hidden` hides it, and `upTo: '5m'` hides it on longer
intervals and `from: '1h'` on shorter ones. `null` takes a limit away. `useAsDefault(drawing)` is the button.
`prices` of each drawing in `now.drawings` is `'changed'` after a split.

## A tool of your own

A tool says what stands where, in CSS pixels. The picture and what can be grabbed
both follow from it.

```ts
import { defineDrawing } from '@candlespan/drawings';

export const zone = defineDrawing({
  id: 'acme/zone', // stored, so it must never change
  name: 'Zone',
  points: 2,
  time: 'ends', // it has no slope, so its start needs no bar
  inputs: { color: { type: 'color', label: 'Color', default: '#0d9488' } },
  shapes: ({ points: [[x0, y0], [x1, y1]], prices: [price], inputs: { color }, format }) => [
    {
      fill: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      color,
    },
    { text: `Zone from ${format(price)}`, at: [Math.min(x0, x1) + 6, Math.min(y0, y1) + 12], color },
  ],
});
```

A shape is a `line`, a `fill` with three or more corners that bulges nowhere inwards, or a `text`. Fills lie
below the candles. `points` has the places of the points, `prices` their prices,
`bars` the numbers of their bars, to count them, `barAt(number)` the prices of such a bar (the same function until a bar changes, so a `WeakMap` can keep for it what you have counted), `y(price)` the place of any other price,
and `width` and `height` are those of the pane. `format(price)` writes a price, `percent(4.5)`
a percentage, `number(1.618)` or `number(ratio, 2)` any other number, and `text('Bars: {count}', { count })` takes the language of the chart. Each of the `inputs` gets a control: an `integer`, a `color` and a `choice` in the bar
of the selected drawing, a `text` and `numbers` in its settings. `numbersIn` reads the numbers.
`handles` is only for a tool that can be taken somewhere else than at its points: a corner
with the time of the first point and the price of the second one is `[0, 1]`. `opensForm` opens the
settings once it is drawn, for a tool that begins with words, and `price: 'none'` is for one whose
prices say nothing. If such a tool stands at prices that it has worked out, `pointsAt` says where, and its points are seen and dragged there.

Six more fields are for some tools only:

| Field        |                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `group`      | Tools with the same one share a button in the bar. Ours are in `'Lines'`, `'Fibonacci'`, `'Shapes'`, `'Patterns'`, `'Positions and measure'` and `'Notes'`. Without it, or alone in its group, a tool has a button of its own. |
| `maxPoints`  | `points: 2, maxPoints: 100`: from 2 to 100 points, as many as somebody sets. `points` in `shapes` then is a list of at least two. The settings have no fields for the points.                                                  |
| `freehand`   | `true` with `maxPoints`: it is drawn in one drag. Its points stand between bars too, each with a `part` from 0 up to 1, the way from its bar to the next one.                                                                  |
| `pointNames` | `['Entry', 'Target', 'Stop']`: what its points are called while it is drawn and in its settings.                                                                                                                               |
| `timeFrom`   | `{ 2: 1 }`: the third point always has the time of the second one, so nobody is asked for it.                                                                                                                                  |
| `endless`    | `true` for lines that go on beyond the points without an input `extend`. Then older bars are loaded for them too.                                                                                                              |

While somebody draws a tool with several points, `shapes` is called once there are two: one that is set, and the one below the
pointer. Each point that is missing has the place and the price of the last one. An `id` without a `/` is for tools of ours. Begin yours with your name, as `acme/zone`, or a later version of
Candlespan could have a tool with the same one. A stored drawing whose number of points does not fit its tool is kept and not shown.
