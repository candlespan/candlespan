# @candlespan/layouts

Several setups of the charts of your page, with names, and charts that share the symbol, the
interval and the crosshair.

[Documentation](https://candlespan.com/docs/layouts/) · [API](https://candlespan.com/api/layouts/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/layouts @candlespan/indicators
```

```ts
import { createChart, type Datafeed, type LastView } from '@candlespan/core';
import { indicators, rsi, sma } from '@candlespan/indicators';
import { layouts, layoutStore } from '@candlespan/layouts';
import { linked } from '@candlespan/layouts/linked';
import { localLayouts } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';

export function show(boxes: HTMLElement[], datafeed: Datafeed, user: { id: string }) {
  const store = layoutStore({ here: localLayouts(user.id) }); // one for all charts of the page
  const link = linked();
  const start: LastView = { symbol: 'ACME', interval: '1h' };
  return boxes.map((box, i) => {
    const name = `chart-${i}`; // the same on every visit
    return createChart(box, {
      ...(store.last(name) ?? start),
      datafeed,
      modules: [volume(), indicators({ available: [sma, rsi] }), layouts({ store, chart: name }), link],
    });
  });
}
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

- `@candlespan/layouts/linked`: charts that share what they show, also without layouts.

All options are in [Layouts](https://candlespan.com/docs/layouts/), [Linked charts](https://candlespan.com/docs/linked-charts/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
