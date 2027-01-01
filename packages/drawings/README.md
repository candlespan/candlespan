# @candlespan/drawings

Trend lines, Fibonacci levels, planned trades, patterns and other drawings of a trader on the charts of Candlespan,
by mouse, by finger and with the keys. There are 34 tools, and your page loads only those that you import.

[Documentation](https://candlespan.com/docs/drawings/) · [API](https://candlespan.com/api/drawings/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/drawings
```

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

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

All options are in [Drawings](https://candlespan.com/docs/drawings/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
