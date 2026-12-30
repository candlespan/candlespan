# Quote

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { quote } from '@candlespan/toolbar/quote';

/** The close of the trading day before, in the currency of the symbol. */
const closes: Record<string, { price: number; day: string; until: number }> = {
  DEMO: { price: 100, day: '2026-12-23', until: Date.UTC(2026, 11, 24, 21) },
};

export function show(container: HTMLElement, datafeed: Datafeed) {
  const since = async ({ id }: { id: string }) => closes[id] ?? null;
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [quote({ since })] });
}
```

The price in the row above the chart: "Last 142.68 +1.80 (+1.28%) since Dec 23". It is
the close of the last bar, also while the crosshair is on another one, and no price to
deal at. "Not live" stands next to it when the prices are old.

| Option  | Default |                                                                                                                                                                                                          |
| ------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `since` | none    | `(symbol: SymbolInfo, signal: AbortSignal) => Promise<QuoteBase \| null>`, the price that the change is counted from. `null`: there is none for this symbol. Without the option there is only the price. |
| `place` | `'top'` | `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                                                                                                                        |

| `QuoteBase` |                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `price`     | Such as the close of the day before. If it is 0 or below, the change has no percentage.                                                     |
| `day`       | Its trading day, as in `'2026-12-23'`. It stands next to the change, so that nobody has to guess.                                           |
| `until`     | When another one counts, in Unix milliseconds, for example the end of this session. Then `since` is asked again, but at most once a minute. |

- **The chart does not guess a base,** because which close counts depends on the market: a session of crypto has no end, and that of a future does not end at midnight.
- `since` is also asked for each new symbol, and when the prices are live again after they were not. `signal` ends when the symbol changes, and after 60 seconds without an answer. Until there is an answer, no change is shown, and never that of the symbol before.
- When it throws, gives a wrong `price` or `day`, or does not answer within 60 seconds, it is asked again after a minute, and `onError` hears of the first failure in a row. The price stays, and so does the change while the `until` of its base is ahead. A base without `until` goes, because a day can have passed.
- `chart.modules.quote.update({ place, since })` changes both while the chart runs. What you leave out stays, and `undefined` is the default.
- For a strip of your own use [`onReadout`](options.md#what-the-chart-shows).
