# @candlespan/react

The charts of Candlespan as a React component, for React 18 and 19. No price goes through
React.

[Documentation](https://candlespan.com/docs/react/) · [API](https://candlespan.com/api/react/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/react
```

If you have no app yet, [New project](https://candlespan.com/docs/react/#new-project) begins with an
empty folder.

A whole `src/App.tsx`:

```tsx
import type { Bar, Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';

// Made-up prices, so that it runs as it is.
const SPANS: Record<string, number> = { '1m': 60_000, '1h': 3_600_000 };
const priceAt = (time: number) =>
  100 + 9 * Math.sin(time / 4e7) + 2 * Math.sin(time / 5e5) + 0.3 * Math.sin(time / 7000);
const barAt = (time: number, span: number): Bar => {
  const end = Math.min(time + span, Date.now());
  const prices = Array.from({ length: 61 }, (_, i) => priceAt(time + (i * (end - time)) / 60));
  return { time, open: prices[0]!, high: Math.max(...prices), low: Math.min(...prices), close: prices[60]! };
};
const openBar = (span: number) => Math.floor(Date.now() / span) * span; // when it began

const datafeed: Datafeed = {
  async resolveSymbol(symbol) {
    return { id: symbol, name: symbol, tickSize: 0.01, timezone: 'UTC', intervals: ['1m', '1h'] };
  },
  async getBars({ interval, before, limit }) {
    const span = SPANS[interval]!;
    const end = before ?? openBar(span) + span;
    return Array.from({ length: limit }, (_, i) => barAt(end - (limit - i) * span, span));
  },
  subscribeBars({ interval }, { onBar }) {
    const span = SPANS[interval]!;
    let time = openBar(span);
    const timer = setInterval(() => {
      // A bar that has closed is sent once more, with its last price.
      for (; time < openBar(span); time += span) onBar(barAt(time, span));
      onBar(barAt(time, span));
    }, 1000);
    return () => clearInterval(timer);
  },
};

export default function App() {
  return <CandlespanChart symbol="DEMO" interval="1m" datafeed={datafeed} style={{ height: 480 }} />;
}
```

## Real prices

The core brings a datafeed with live prices of Binance, one file to copy. It needs no key:

```sh
cp node_modules/@candlespan/core/examples/react/src/datafeed.ts src/datafeed.ts
```

Then `src/App.tsx` is only this:

```tsx
import { CandlespanChart } from '@candlespan/react';
import { createDatafeed } from './datafeed';

const datafeed = createDatafeed(window); // once, outside of the component

export default function App() {
  return <CandlespanChart symbol="BTCUSDT" interval="1m" datafeed={datafeed} style={{ height: 480 }} />;
}
```

**The prices come from Binance's public API. Anyone who ships it has to check Binance's
terms.** A pair that is halted while the page is open still looks live. What else to know is in
`node_modules/@candlespan/core/examples/README.md`. For a server of your own copy
`node_modules/@candlespan/core/examples/websocket/datafeed.ts`: its first lines say what it
expects of the server, and it gets the address: `createDatafeed('https://prices.example')`.

## More

The documentation is at [candlespan.com](https://candlespan.com/docs/), and in
`node_modules/@candlespan/core/docs/`. [React](https://candlespan.com/docs/react/) shows how to
add volume and other modules, switch the theme, follow the symbol, call the chart through a
`ref` and use it in Next.js. [Datafeed](https://candlespan.com/docs/datafeed/) has the rules for your prices, and what to do when
the chart stays empty.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together. If npm says "Could not resolve dependency:
peer @candlespan/core", run the first line above again: it gets the same version of both.
