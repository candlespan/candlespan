# @candlespan/drawings

Trend lines, levels, rectangles and other drawings of a trader on the charts of Candlespan,
by mouse and by finger.

```sh
npm install @candlespan/core @candlespan/drawings
```

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { channel, drawings, fibonacci, horizontalLine, measure, ray, rectangle, regressionChannel, text, trendLine, verticalLine } from '@candlespan/drawings'
import { localSaved } from '@candlespan/core/storage'

export function show(container: HTMLElement, datafeed: Datafeed) {
  const { saved, save, moved } = localSaved('person-1', 'main')
  const chart = createChart(container, {
    ...{ symbol: 'DEMO', interval: '1m', datafeed, saved, onSave: save, onChange: moved },
    modules: [drawings({ available: [trendLine, horizontalLine, verticalLine, ray, channel, regressionChannel, rectangle, fibonacci, measure, text] })],
  })
  chart.modules.drawings?.use('trend-line') // what the menu does
}
```

`datafeed` gives the chart your prices. A whole page, with made-up prices to begin with, is under
"Quick start" in `node_modules/@candlespan/core/README.md`.

All options are in the documents of the core, in `node_modules/@candlespan/core/docs/`:
`drawings.md`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
