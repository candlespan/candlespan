# Settings of a trader, with a form

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { chartSettings } from '@candlespan/toolbar/chart-settings';
import { localSaved } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';

export function show(container: HTMLElement, datafeed: Datafeed, user: { id: string }) {
  const { saved, save } = localSaved(user.id, 'main');
  const modules = [volume(), chartSettings()];
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules, saved, onSave: save });
}
```

A button "Settings" opens a form beside the chart, or below a narrow one. It has the
colors of the prices, the grid, the legend and the time zone, and below them the
settings of every other module that has [a table with fields](modules.md#settings-of-a-trader),
also of yours. There is no "OK": a choice counts at once, a number with Enter or when
its field is left. What a trader has set has "Default" beside it, which takes it back.

| Option     |                                                         |
| ---------- | ------------------------------------------------------- |
| `place`    | `'side'`, or an element of your page. Default `'side'`. |
| `controls` | `false`: only your code opens the form. Default `true`. |

What traders must not change goes into `fixed` of the [chart](options.md), such as
`fixed: ['chartSettings.timezone', 'volume.height']`. The form leaves it out.

## A form or a button of yours

```ts
import type { ChartSettingsApi } from '@candlespan/toolbar/chart-settings';

export function gridSwitch(look: ChartSettingsApi, input: HTMLInputElement) {
  input.onchange = () => look.set({ grid: input.checked });
  return look.watch(() => (input.checked = look.now.grid));
}
```

| Setting                    |             |                                                                                                                    |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| `upOnDark`, `downOnDark`   | `'#rrggbb'` | Rising and falling prices on a dark theme.                                                                         |
| `upOnLight`, `downOnLight` | `'#rrggbb'` | The same on a light one: a color that is clear on black is not on white.                                           |
| `grid`                     | `boolean`   | `true`: the lines of the page, and both if it has none.                                                            |
| `legend`                   | `boolean`   | The prices of the bar and the values of the modules. The name of the symbol stays as the page has it.              |
| `timezone`                 | `string`    | `'exchange'` for the one of the symbol, `'local'` for the clock of this computer, or an IANA name such as `'UTC'`. |

`chart.modules.chartSettings` has:

|                                     |                                                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `now`                               | What counts, all seven. Until the trader sets something, it is what the page has.                                         |
| `from`                              | Who has set each one: `'page'`, `'person'` for the trader, or `'layout'` for what the trader has only in this chart.      |
| `watch(listener)`                   | Calls it now and after every change, whoever made it. Returns the end of it.                                              |
| `isOpen`, `open(button)`, `close()` | The form, [from a button of yours](using-modules.md#open-our-lists-from-your-own-button). `watch` tells of it too.        |
| `set(changes)`                      | For the trader. `undefined` is a button "Default". A wrong value or an unknown name throws, and then nothing has changed. |

- **The value of the trader counts until `set({ grid: undefined })`.** `chart.update({ grid })` sets what everybody else has.
- The two colors are in candles, volume, legend and every module that reads the theme. An error stays red.
- While the clock is another one than that of the page, the legend names it.
- What was set lasts as long as the chart, also when the module is replaced. The page [saves it](saving.md) with everything else.
- "Colors only in this chart" in the form keeps the colors for this chart alone, for one to practise on. In code: `set(colors, 'layout')`.
- A color that is close to the background, or to the other one, gets a line "Hard to see". It counts all the same.
