# More

On a phone the buttons at the end of the row stand below the chart, in one line. Those
that do not fit can be pushed into view. With this module they go into a list behind the
button "More" at the end of that line:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { chartType, candles, line } from '@candlespan/chart-types';
import { indicators, rsi, sma } from '@candlespan/indicators';
import { more } from '@candlespan/toolbar/more';
import { navigation } from '@candlespan/toolbar/navigation';
import { priceScale } from '@candlespan/chart-types/scales';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const types = chartType({ available: [candles, line] });
  const modules = [types, indicators({ available: [sma, rsi] }), priceScale(), navigation(), more()];
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules });
}
```

- **The order is yours:** the last button of `modules` goes first. Where all of them fit there is no "More".
- The interval always stays, and so does a [button of your own](custom-button.md) with `look: 'primary'`.
- A button that opens a list shows it in the same place, with "Back" above it.
- A button moves only when the width of the chart, the list of modules or the language changes, or when a button gets wider or narrower, such as that of the interval.
