# @candlespan/context-menu

A menu with a right click or a long press on the charts of Candlespan, with items of the
modules and of your page.

```sh
npm install @candlespan/core @candlespan/context-menu @candlespan/indicators @candlespan/toolbar
```

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { contextMenu, customMenuItem } from '@candlespan/context-menu'
import { ema, indicators } from '@candlespan/indicators'
import { chartSettings } from '@candlespan/toolbar/chart-settings'

export function show(container: HTMLElement, datafeed: Datafeed, addAlert: (symbol: string, price: number) => void) {
  return createChart(container, {
    ...{ symbol: 'DEMO', interval: '1m', datafeed },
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
  })
}
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`context-menu.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
