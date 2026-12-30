# @candlespan/context-menu

A menu with a right click or a long press on the charts of Candlespan, with items of the
modules and of your page.

[Documentation](https://candlespan.com/docs/context-menu/) · [API](https://candlespan.com/api/context-menu/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/context-menu @candlespan/indicators @candlespan/toolbar
```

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

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

All options are in [A menu with a right click](https://candlespan.com/docs/context-menu/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
