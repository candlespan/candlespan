# @candlespan/svelte

The charts of Candlespan as a Svelte attachment, for Svelte 5.32 and newer. No price goes through
Svelte.

[Documentation](https://candlespan.com/docs/svelte/) · [API](https://candlespan.com/api/svelte/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/svelte
```

If you have no app yet, [New project](https://candlespan.com/docs/svelte/#new-project) begins with an
empty folder.

A whole `src/App.svelte`:

```svelte
<script lang="ts">
  import type { Bar, Datafeed } from '@candlespan/core';
  import { chartAttachment } from '@candlespan/svelte';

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

  const { attach } = chartAttachment(() => ({ symbol: 'DEMO', interval: '1m', datafeed }));
</script>

<div style="height: 480px" {@attach attach}></div>
```

## Real prices

The core brings a datafeed with live prices of Binance, one file to copy. It needs no key:

```sh
cp node_modules/@candlespan/core/examples/svelte/src/datafeed.ts src/datafeed.ts
```

Then `src/App.svelte` is only this:

```svelte
<script lang="ts">
  import { chartAttachment } from '@candlespan/svelte';
  import { createDatafeed } from './datafeed';

  const datafeed = createDatafeed(globalThis); // one for all charts of the page
  const { attach } = chartAttachment(() => ({ symbol: 'BTCUSDT', interval: '1m', datafeed }));
</script>

<div style="height: 480px" {@attach attach}></div>
```

**The prices come from Binance's public API. Anyone who ships it has to check Binance's
terms.** A pair that is halted while the page is open still looks live. What else to know is in
`node_modules/@candlespan/core/examples/README.md`. For a server of your own copy
`node_modules/@candlespan/core/examples/websocket/datafeed.ts`: its first lines say what it
expects of the server, and it gets the address: `createDatafeed('https://prices.example')`.

## More

The documentation is at [candlespan.com](https://candlespan.com/docs/), and in
`node_modules/@candlespan/core/docs/`. [Svelte](https://candlespan.com/docs/svelte/) shows how to
add volume and other modules, follow the symbol, call the chart, save what a trader sets, use it in
SvelteKit and put a component of yours into a panel. [Datafeed](https://candlespan.com/docs/datafeed/) has the rules for your prices,
and what to do when the chart stays empty.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together. If npm says "Could not resolve dependency:
peer @candlespan/core", run the first line above again: it gets the same version of both.
