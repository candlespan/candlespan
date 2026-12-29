# @candlespan/layouts

Several setups of the charts of your page, with names, and charts that share the symbol, the
interval and the crosshair.

```sh
npm install @candlespan/core @candlespan/layouts @candlespan/indicators
```

```ts
import { createChart, type Datafeed, type LastView } from '@candlespan/core'
import { indicators, rsi, sma } from '@candlespan/indicators'
import { layouts, layoutStore } from '@candlespan/layouts'
import { linked } from '@candlespan/layouts/linked'
import { localLayouts } from '@candlespan/core/storage'
import { volume } from '@candlespan/indicators/volume'

export function show(boxes: HTMLElement[], datafeed: Datafeed, user: { id: string }) {
  const store = layoutStore({ here: localLayouts(user.id) }) // one for all charts of the page
  const link = linked()
  const start: LastView = { symbol: 'ACME', interval: '1h' }
  return boxes.map((box, i) => {
    const name = `chart-${i}` // the same on every visit
    return createChart(box, {
      ...(store.last(name) ?? start),
      datafeed,
      modules: [volume(), indicators({ available: [sma, rsi] }), layouts({ store, chart: name }), link],
    })
  })
}
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`.

- `@candlespan/layouts/linked`: charts that share what they show, also without layouts.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`layouts.md`, `linked-charts.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
