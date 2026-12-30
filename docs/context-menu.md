# A menu with a right click

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { contextMenu, customMenuItem } from '@candlespan/context-menu';
import { ema, indicators } from '@candlespan/indicators';
import { chartSettings } from '@candlespan/toolbar/chart-settings';

export function show(container: HTMLElement, datafeed: Datafeed, addAlert: (symbol: string, price: number) => void) {
  return createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [
      contextMenu(),
      customMenuItem({
        name: 'alert',
        label: 'Add alert',
        icon: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4',
        onPress: ({ state }, { price }) => addAlert(state.symbol, price!),
      }),
      indicators({ available: [ema], initial: [{ id: 'ema' }] }),
      chartSettings(),
    ],
  });
}
```

It opens with a right click, a finger that rests for half a second, the menu key and
Shift+F10. It has what can be done with the thing that is there:

| Where                                                                                                | What it has                                                                                                          |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| The chart itself                                                                                     | Copy the price, your items, back to the newest bar, auto scale, hide the drawings, the [settings](chart-settings.md) |
| The price axis                                                                                       | The same about the price, and what [the price scale](scales.md) can show                                             |
| An [indicator](indicators.md) or a [compared symbol](compare.md): its line, or its row in the legend | Settings, hide or show, remove                                                                                       |
| A [drawing](drawings.md)                                                                             | Settings, copy, lock, hide, bring to front, send to back, delete                                                     |

- **The items come from the modules in your list.** Without `chartSettings` there is no "Settings", and without `contextMenu` the browser shows its own menu everywhere.
- In a field the menu of the browser opens in any case, because a trader needs it to paste.
- The menu key opens the menu of the selected drawing, or else that of the place at the crosshair.
- "Copy price" needs a page with `https`. On another one the browser copies nothing, so the item is not there.

## An item of yours

Several items are several modules, each with a name of its own. They stand in the order of
the list, behind "Copy price".

| Option    | Default                   |                                                                                          |
| --------- | ------------------------- | ---------------------------------------------------------------------------------------- |
| `name`    |                           | The key of its API: `chart.modules.alert`.                                               |
| `label`   |                           | Its text. It is translated if the [language](theme-and-language.md) of the chart has it. |
| `onPress` |                           | `(chart, place, signal) => void`, or a promise.                                          |
| `icon`    | none                      | The `d` of an SVG path, drawn with lines in a square of 24.                              |
| `where`   | in the plot of the prices | `(place) => boolean`: in which places it stands.                                         |

`place` is where the menu was opened, also when the chart has moved since:

|         |                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------- |
| `area`  | `'plot'` or `'price-axis'` of the candles, `'pane'` or `'pane-axis'` of a pane below, or `'time-axis'`. |
| `price` | At this height, a whole number of ticks. `null` where the candles are not.                              |
| `time`  | Of the bar at this place, in milliseconds UTC. `null` where no bar is.                                  |

What `onPress` throws goes to `onError`. `signal` aborts when the item or the chart goes.
`chart.modules.alert.update({ label: 'Alert…' })` changes any option but the name.

## Change a menu, or show your own

`change` gets every menu before it opens, also that of an indicator or a drawing, and returns
its groups. A line stands between two groups. This one leaves an item out, and adds one to every
indicator:

```ts
import { contextMenu } from '@candlespan/context-menu';

export const menu = (explain: (indicator: string) => void) =>
  contextMenu({
    change({ title, groups }) {
      const left = groups.map((group) => ({ ...group, items: group.items.filter(({ key }) => key !== 'copy-price') }));
      return title?.startsWith('EMA')
        ? [...left, { items: [{ key: 'explain', label: 'What is this?', run: () => explain(title) }] }]
        : left;
    },
  });
```

The items have these keys: `copy-price`, `latest`, `auto-scale`, `settings`, `hide-drawings`,
and `linear`, `logarithmic`, `price`, `percent` and `index` on the price axis. Those of a thing are
`settings`, `edit`, `hide`, `show`, `again`, `copy`, `lock`, `front`, `back` and `remove`. Yours has its name.

**With an empty list ours does not open**, and neither does that of the browser. Show your own at `clientX` and
`clientY`, with the same `groups`: an item has a `label`, an `icon`, and `run()` does what ours would do. One with
`off` cannot be used now, and says why.

For things that your own module draws see [Something that can be pressed or dragged](modules.md#something-that-can-be-pressed-or-dragged).
