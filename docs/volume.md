# Volume

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { volume } from '@candlespan/indicators/volume';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [volume()] });
  const button = document.createElement('button');
  button.textContent = 'Colored columns';
  button.onclick = () => chart.modules.volume?.set({ color: 'direction' });
  container.after(button);
}
```

A button of your own acts for the trader, so it calls `set`. `update` is what the page
wants as a default, and does nothing for a trader who has already chosen.

Gray columns in a pane of their own below the prices. Its axis begins at 0, and
columns, numbers and crosshair use this one scale. The legend shows the volume of
a bar, for example `1.2K`, written as in the language of the chart. Zoomed out
until bars are narrower than a pixel, neighbors share a column, that of the
largest volume.

These columns stand under their time. You can also [show volume by price instead of time](https://candlespan.com/examples/volume-studies/).

A symbol whose bars have no volume, or only 0, has no pane: the prices get its
room.

To have the columns behind the candles, in the colors of the candles:

```ts
import { volume } from '@candlespan/indicators/volume';

export const columns = volume({ pane: 'main', color: 'direction' });
```

There they have a scale of their own that no axis shows. The price axis stays as
it is.

| Option    | Default     |                                                                                                                                                                              |
| --------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pane`    | `'own'`     | `'own'`: below the prices. `'main'`: behind the candles.                                                                                                                     |
| `color`   | `'neutral'` | `'neutral'` is the text color of the theme, `'direction'` its up and down colors.                                                                                            |
| `height`  | 0.2         | Only behind the candles: of the tallest visible column, as a share of the pane, 0.01 to 1. How high a pane is says [`panes.height`](options.md#look-and-input) of the chart. |
| `opacity` | 0.5         | Of the columns, 0 to 1, on top of the one of the theme colors.                                                                                                               |
| `legend`  | `true`      | Whether the legend has a row with the volume.                                                                                                                                |

`volume(options)` is what the page wants in every chart. In one chart
`chart.modules.volume` has:

|                   |                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `now`             | What counts, all five.                                                                   |
| `from`            | Who has set each one: `'page'`, or `'layout'` and `'person'` for the trader.             |
| `watch(listener)` | Calls it now and after every change, whoever made it. Returns the end of it.             |
| `set(options)`    | For the trader. `undefined` is a button "Default": the option is that of the page again. |
| `update(options)` | For the page. `undefined` puts an option back to the default in the table above.         |

What you leave out stays as it is. A wrong value or an unknown name throws, and then
nothing has changed. What the trader has set lasts as long as the chart, also when the
module is replaced.
