# @candlespan/alerts

The price alerts of a trader as lines on a Candlespan chart. Your server watches the prices.

```sh
npm install @candlespan/core @candlespan/alerts
```

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { alerts, type AlertList, type AlertSource } from '@candlespan/alerts'

const source: AlertSource = {
  getAlerts: async (signal) => ({ alerts: (await (await fetch('/my/alerts', { signal })).json()) as AlertList['alerts'] }),
}

export const show = (container: HTMLElement, datafeed: Datafeed) =>
  createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [alerts({ source })] })
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`alerts.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
