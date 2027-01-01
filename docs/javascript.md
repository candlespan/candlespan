# JavaScript

Candlespan is an open source candlestick chart library that runs in plain JavaScript. You need no
TypeScript, no framework and no build step: one HTML file is a page with a live chart, drawn with
WebGL2, or on a 2D canvas in a browser without it. The same code runs with a bundler, and an editor knows the types there.

The package is [on npm](https://www.npmjs.com/package/@candlespan/core), and its [API](https://candlespan.com/api/core/)
has every name with its type. Your prices come in through a [datafeed](datafeed.md), and
[indicators](indicators.md) and [drawing tools](drawings.md) are modules that you add.

## Run the complete example

Save this as `index.html` and open the file in your browser:

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>Candlestick chart</title>
  <div id="chart" style="height: 480px"></div>
  <script type="module">
    import { createChart } from 'https://cdn.jsdelivr.net/npm/@candlespan/core@0.1.6/dist/index.js';

    // Made-up prices, so that it runs as it is.
    const SPANS = { '1m': 60_000, '1h': 3_600_000 };
    const priceAt = (time) => 100 + 9 * Math.sin(time / 4e7) + 2 * Math.sin(time / 5e5) + 0.3 * Math.sin(time / 7000);
    const barAt = (time, span) => {
      const end = Math.min(time + span, Date.now());
      const prices = Array.from({ length: 61 }, (_, i) => priceAt(time + (i * (end - time)) / 60));
      return { time, open: prices[0], high: Math.max(...prices), low: Math.min(...prices), close: prices[60] };
    };
    const openBar = (span) => Math.floor(Date.now() / span) * span; // when it began

    const datafeed = {
      async resolveSymbol(symbol) {
        return { id: symbol, name: symbol, tickSize: 0.01, timezone: 'UTC', intervals: ['1m', '1h'] };
      },
      async getBars({ interval, before, limit }) {
        const span = SPANS[interval];
        const end = before ?? openBar(span) + span;
        return Array.from({ length: limit }, (_, i) => barAt(end - (limit - i) * span, span));
      },
      subscribeBars({ interval }, { onBar }) {
        const span = SPANS[interval];
        let time = openBar(span);
        const timer = setInterval(() => {
          // A bar that has closed is sent once more, with its last price.
          for (; time < openBar(span); time += span) onBar(barAt(time, span));
          onBar(barAt(time, span));
        }, 1000);
        return () => clearInterval(timer);
      },
    };

    createChart(document.getElementById('chart'), { symbol: 'DEMO', interval: '1m', datafeed });
  </script>
</html>
```

You see DEMO with one-minute candles, and a new price each second.
**Next, connect your data:** [bars that you have](#show-your-own-bars), or
[live prices](#connect-live-prices).

The chart fills its element and follows its size, so give the element a height. With `min-height`
alone it has none, and nothing is shown.

## Show your own bars

An array of OHLC bars is enough for a chart. The oldest bar stands first, and `time` is when the bar
began, in milliseconds since 1970 in UTC. For a day that is midnight:

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>Candlestick chart with volume</title>
  <div id="chart" style="height: 480px"></div>
  <script type="importmap">
    {
      "imports": {
        "@candlespan/core": "https://cdn.jsdelivr.net/npm/@candlespan/core@0.1.6/dist/index.js",
        "@candlespan/core/internal/": "https://cdn.jsdelivr.net/npm/@candlespan/core@0.1.6/dist/internal/",
        "@candlespan/indicators/volume": "https://cdn.jsdelivr.net/npm/@candlespan/indicators@0.1.6/dist/volume.js"
      }
    }
  </script>
  <script type="module">
    import { createChart } from '@candlespan/core';
    import { volume } from '@candlespan/indicators/volume';

    const bars = [
      { time: Date.UTC(2026, 0, 5), open: 100, high: 104, low: 99, close: 103, volume: 1200 },
      { time: Date.UTC(2026, 0, 6), open: 103, high: 105, low: 101, close: 102, volume: 900 },
      { time: Date.UTC(2026, 0, 7), open: 102, high: 108, low: 102, close: 107, volume: 1700 },
      { time: Date.UTC(2026, 0, 8), open: 107, high: 109, low: 104, close: 105, volume: 1100 },
      { time: Date.UTC(2026, 0, 9), open: 105, high: 111, low: 105, close: 110, volume: 1500 },
    ];

    const datafeed = {
      resolveSymbol: async (symbol) => ({
        id: symbol,
        name: symbol,
        tickSize: 0.01,
        timezone: 'UTC',
        intervals: ['1D'],
      }),
      // All bars at once, and nothing older.
      getBars: async ({ before }) => (before === undefined ? bars : []),
      // No live prices, so the chart says "Not live". Without this call the last close would look like the price of now.
      subscribeBars(request, { onDisconnect }) {
        onDisconnect();
        return () => {};
      },
    };

    createChart(document.getElementById('chart'), { symbol: 'ACME', interval: '1D', datafeed, modules: [volume()] });
  </script>
</html>
```

In place of the array `getBars` can return what your server answers, for example
`(await fetch('/bars.json')).json()`. With a file of a trader begin with
[candles from a CSV file](https://candlespan.com/examples/csv-candlestick-chart/).

The `importmap` tells the browser where each package is. It needs a line for each entry point that
you import, and the one that ends with `internal/` for what the packages share. All lines have the
same version. [Without a bundler](embedding.md#without-a-bundler) has more about it.

## Connect live prices

The core brings a datafeed with live prices of Binance in plain JavaScript. It needs no key. Put
this in place of the whole `<script>` of the first example:

```html
<script type="module">
  import { createChart } from 'https://cdn.jsdelivr.net/npm/@candlespan/core@0.1.6/dist/index.js';
  import { createDatafeed } from 'https://cdn.jsdelivr.net/npm/@candlespan/core@0.1.6/examples/plain-js/datafeed.js';

  const datafeed = createDatafeed(window); // one for all charts of the page

  createChart(document.getElementById('chart'), { symbol: 'BTCUSDT', interval: '1m', datafeed });
</script>
```

**The prices come from Binance's public API. Anyone who ships it has to check Binance's
terms.** A pair that is halted while the page is open still looks live, see
[what to know before you copy it](../examples/README.md#moving-a-folder-into-your-own-project).

For prices of your own server write the three functions of a [datafeed](datafeed.md) yourself:
`subscribeBars` gets `onBar` for each new price, and `onDisconnect` and `onReconnect` for the
connection. The chart then says when its prices are not live, and loads what it has missed.

## Change and remove the chart

`createChart` returns the chart. `update` changes any [option](options.md) while it runs, and
`destroy` ends the subscription and takes out all that the chart has added to your page:

```html
<script type="module">
  import { createChart } from '@candlespan/core';

  const chart = createChart(document.getElementById('chart'), { symbol: 'DEMO', interval: '1m', datafeed });

  document.getElementById('hour').onclick = () => chart.update({ interval: '1h' });
  document.getElementById('close').onclick = () => chart.destroy();
</script>
```

## Use npm and a bundler

With [Vite](https://vite.dev/guide/), whose guide says which Node it needs:

```sh
npm create --yes vite@latest my-chart -- --template vanilla --no-interactive
cd my-chart
npm install @candlespan/core
```

There `import { createChart } from '@candlespan/core'` needs no address and no `importmap`, and the
bundler leaves out what you do not use. The rest of the code stays the same. For the types in an editor
write `/** @type {import('@candlespan/core').Datafeed} */` above your datafeed. In TypeScript begin with
the [quick start](../README.md#quick-start).

## Before you ship

- **Serve the files yourself.** Whoever controls a CDN controls the page on which your customers trade. Copy the `dist/` folder of each package from npm to your server, and write its address in place of that of the CDN.
- Without a bundler the browser loads the whole file of each entry point. The [sizes in the README](../README.md#packages) count on a bundler.
- It runs in [these browsers](../README.md#browsers).
- A strict [Content Security Policy](embedding.md#a-content-security-policy) has to allow the inline scripts, or you put them into files.
