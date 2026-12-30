# @candlespan/indicators

Indicators for the charts of Candlespan: 69 of them, such as SMA, RSI, MACD and Bollinger
Bands, volume, and what you need to write your own. Only those that you import are in your
page.

[Documentation](https://candlespan.com/docs/indicators/) · [API](https://candlespan.com/api/indicators/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/indicators
```

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const studies = indicators({
    available: [sma, ema, rsi, macd],
    initial: [{ id: 'sma', inputs: { length: 50 } }],
  });
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });
}
```

`datafeed` gives the chart your prices. A whole page, with made-up
prices to begin with, is in [A first chart](https://candlespan.com/docs/first-chart/).

- `@candlespan/indicators/volume`: volume in columns.
- `@candlespan/indicators/sets`: whole lists of indicators that a trader saves by name, and those that you offer.
- `@candlespan/indicators/volume-studies`: how much was traded at which price, as a volume profile.
- `@candlespan/indicators/math`: averages and windows, for an indicator of yours.
- `@candlespan/indicators/i18n/pl`: the Polish texts: `language(pl, ofIndicators)`. Ten more languages are there in the same way, such as `i18n/de`.

All options are in [Indicators](https://candlespan.com/docs/indicators/), [Volume](https://candlespan.com/docs/volume/), [Volume by price](https://candlespan.com/docs/volume-studies/).
The same texts are in `node_modules/@candlespan/core/docs/`.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
