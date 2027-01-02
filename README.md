# Candlespan

An open source stock and candlestick chart library with indicators, drawing tools, price alerts and saved layouts.
It is written in TypeScript, for React, Vue, Svelte, Angular or any web page, and draws with WebGL, or
[on a 2D canvas](#browsers) by itself where a browser has none.

**[candlespan.com](https://candlespan.com/)** · [Documentation](https://candlespan.com/docs/) · [Examples](https://candlespan.com/examples/) · [API](https://candlespan.com/api/) · [npm](https://www.npmjs.com/package/@candlespan/core)

<a href="https://candlespan.com/examples/everything/">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/candlespan/candlespan/main/.github/chart-light.png">
  <img src="https://raw.githubusercontent.com/candlespan/candlespan/main/.github/chart-dark.png" alt="A chart with made-up prices of ACME: candles with two averages, volume and an RSI below, drawing tools at the left, and buttons above.">
</picture>
</a>

**[Try it live](https://candlespan.com/examples/everything/)**, with made-up prices.

An alternative to the charting libraries of TradingView? [Candlespan, Lightweight Charts or Advanced Charts](docs/alternatives.md)
says which library fits which page, and names other open source ones.

It gives your traders a whole chart, and it runs in your own page: no account, no server of ours, no logo of ours on
the chart, under the Apache 2.0 license. When your datafeed says that its connection is lost, the chart says that its
prices are not live, and it loads what it has missed when the connection is back.

It works with any framework or with none. [React](#react), [Vue](#vue), [Svelte](#svelte) and
[Angular](#angular) have packages of their own, and in plain [JavaScript](docs/javascript.md) one
HTML file without a bundler is enough.

You bring the prices, for the library has none.
**This is the first version:** all of what is here works, and it follows [semver](https://semver.org).
0.1.x only fixes and adds, and 0.2 may change names and options. There is no trading from the chart. [Scripts of traders](docs/script-editor.md) are
experimental, and nobody outside of the project has audited [their sandbox](docs/sandbox.md).

## Quick start

No app yet? [New project](#new-project) begins with an empty folder. In an app that you have:

```sh
npm install @candlespan/core
```

Put `<div id="chart" style="height: 480px"></div>` into your page, and this into a file that the
page loads, such as `src/main.ts`:

```ts
import { createChart, type Bar, type Datafeed } from '@candlespan/core';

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

createChart(document.getElementById('chart')!, { symbol: 'DEMO', interval: '1m', datafeed });
```

You see DEMO with one-minute candles, and a new price each second.
**Next, connect your data:** [live prices to try it with](#real-prices), or [your own server](#your-own-server).

The chart fills its container and follows its size, so give the container a
height. `min-height` alone is not enough, and in a flex column it takes
`flex: 1; min-height: 0`. An element that is `inline` has no height, such as the
host element of an Angular component: make it a `block`.

### New project

With [Vite](https://vite.dev/guide/), whose guide says which Node it needs:

```sh
npm create --yes vite@latest my-chart -- --template vanilla-ts --no-interactive
cd my-chart
npm install @candlespan/core
```

`--yes` and `--no-interactive` answer the questions of npm and Vite, and the last line installs
Vite too. Replace the whole `index.html`:

```html
<!doctype html>
<div id="chart" style="height: 480px"></div>
<script type="module" src="/src/main.ts"></script>
```

Replace the whole `src/main.ts` with the code above, and start it:

```sh
npm run dev
```

Open the address in the terminal. You see DEMO with one-minute candles, and a new price each second.
Then [connect your data](#real-prices).

## Real prices

Do you have a file and no server? [Start with an OHLC file](https://candlespan.com/examples/csv-candlestick-chart/):
it becomes a chart without a request.

The package brings a datafeed with live prices of Binance, one file to copy. It needs no key:

```sh
cp node_modules/@candlespan/core/examples/vite/src/datafeed.ts src/datafeed.ts
```

Then `src/main.ts` is only this:

```ts
import { createChart } from '@candlespan/core';
import { createDatafeed } from './datafeed';

const datafeed = createDatafeed(window); // one for all charts of the page

createChart(document.getElementById('chart')!, { symbol: 'BTCUSDT', interval: '1m', datafeed });
```

**The prices come from Binance's public API. Anyone who ships it has to check Binance's
terms.** A pair that is halted while the page is open still looks live, see
[what to know before you copy it](examples/README.md#moving-a-folder-into-your-own-project).

### Your own server

Copy this file in place of the one above:

```sh
cp node_modules/@candlespan/core/examples/websocket/datafeed.ts src/datafeed.ts
```

The import stays, but this `createDatafeed` takes the address of your server:
`createDatafeed('https://prices.example')`. Its first lines say what it expects of the server.
Change `BTCUSDT` to a symbol that your server knows, and read the
[rules for a datafeed](docs/datafeed.md#rules).

## Work with the chart

`interval` is the candle span: the time that one candle covers, here one minute.

In plain JavaScript leave out the types, such as `type Bar`, `: Datafeed` and `!`.
[JavaScript](docs/javascript.md) has whole pages without them.
If you check your `.js` files with TypeScript 5.5 or newer,
`/** @import { Datafeed } from '@candlespan/core' */` brings a type back for `@type` and
`@param`.

Without a bundler the browser finds the packages through an
[import map](docs/embedding.md#without-a-bundler).

`createChart` returns an object that controls the chart, so keep it if you want to
change something later:

```ts
import type { Chart } from '@candlespan/core';

export function show(chart: Chart): void {
  chart.update({ symbol: 'OTHER', interval: '1h' }); // one load, not two
  chart.reload(); // loads everything again, for example after a split
  chart.destroy(); // ends requests and live data, removes DOM and listeners
}
```

Call `destroy()` when you remove the chart from the page. Importing a package
touches neither `window` nor `document`, so server rendering (SSR) works. Call
`createChart` in the browser only.

## Datafeed

Your prices come from an object with three functions: `resolveSymbol`, `getBars` and
`subscribeBars`. A wrong price is worse than none, so there are rules for them:
[Datafeed](docs/datafeed.md) has the types and the rules, and says how to tell that the
connection is lost. If the chart stays empty or says something, look into
[What you see, and what to do](docs/datafeed.md#what-you-see-and-what-to-do).

## Packages

Each part is a package, so you install what you use:

```sh
npm install @candlespan/core @candlespan/indicators # and the others that you use
```

All packages of Candlespan have the same version. Install and update them in one command, so that
they fit together. With TypeScript you
need version 5.4 or newer, and `moduleResolution` has to be `bundler`, or `node16` or `nodenext` in an ES module. The documents and the examples are in `@candlespan/core` too.

| Package                    | What you import                                                                                               | kB for your page, minified and gzipped |                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@candlespan/core`         | `@candlespan/core`                                                                                            | 62                                     | Candles, live prices, older history on demand, pan, zoom, crosshair. Every other package needs it                                                              |
|                            | [`@candlespan/core/theme`](docs/theme-and-language.md), [`@candlespan/core/i18n`](docs/theme-and-language.md) | 1                                      | Dark, light, your own colors, and themes that load later and change at any time. English, and eleven other languages for about 7 kB each                       |
|                            | [`@candlespan/core/storage`](docs/saving.md)                                                                  | 5                                      | Keeps what a trader sets, in the browser                                                                                                                       |
|                            | [`@candlespan/core/custom-button`](docs/custom-button.md)                                                     | 2                                      | A button of yours at the chart                                                                                                                                 |
|                            | [`@candlespan/core/custom-panel`, `@candlespan/core/custom-dialog`](docs/custom-panel-and-dialog.md)          | 4, 5                                   | A panel or a dialog of yours, with any framework in it                                                                                                         |
|                            | [`@candlespan/core/view`](docs/view.md)                                                                       | 5                                      | Your page reads and sets what is in sight, and hears of each change                                                                                            |
|                            | [`@candlespan/core/built-intervals`](docs/datafeed.md#intervals-that-you-do-not-have)                         | 6                                      | Intervals that your datafeed does not have, built from smaller ones                                                                                            |
| `@candlespan/indicators`   | [`@candlespan/indicators`](docs/indicators.md)                                                                | 63                                     | 69 of them, such as SMA, RSI, MACD and Bollinger Bands, and your own. Only those that you import are in your page. Traders add and configure them on the chart |
|                            | [`@candlespan/indicators/volume`](docs/volume.md)                                                             | 9                                      | Columns in a pane below the candles, or behind them                                                                                                            |
|                            | [`@candlespan/indicators/sets`](docs/indicators.md#sets-of-indicators)                                        | 14                                     | Whole lists of indicators by name: a trader saves them and puts them on another chart, and you can offer some                                                  |
|                            | [`@candlespan/indicators/volume-studies`](docs/volume-studies.md)                                             | 40                                     | Volume profiles: how much was traded at which price, and the average price since a bar                                                                         |
| `@candlespan/chart-types`  | [`@candlespan/chart-types`](docs/chart-types.md)                                                              | 20                                     | The same prices as bars, a line, an area, Heikin Ashi and more                                                                                                 |
|                            | [`@candlespan/chart-types/scales`](docs/scales.md)                                                            | 14                                     | The prices on a logarithm, in percent or as an index                                                                                                           |
| `@candlespan/scripts`      | [`@candlespan/scripts`](docs/sandbox.md)                                                                      | 17                                     | Experimental. Indicators that traders write in TypeScript. They run in a sandbox, a file of 109 kB that loads with the first one.                              |
|                            | [`@candlespan/scripts/editor`](docs/script-editor.md)                                                         | 51                                     | Experimental. An editor beside the chart, with examples and earlier versions                                                                                   |
| `@candlespan/drawings`     | [`@candlespan/drawings`](docs/drawings.md)                                                                    | 50                                     | 34 tools, such as trend lines, Fibonacci levels, long and short positions and patterns, by mouse and by finger                                                 |
| `@candlespan/toolbar`      | [`@candlespan/toolbar/interval-menu`](docs/interval-menu.md)                                                  | 9                                      | The intervals of the symbol with the favorites of the trader                                                                                                   |
|                            | [`@candlespan/toolbar/chart-settings`](docs/chart-settings.md)                                                | 13                                     | A form with the settings of the chart                                                                                                                          |
|                            | [`@candlespan/toolbar/symbol-search`](docs/symbol-search.md)                                                  | 8                                      | A field above the chart that finds other symbols                                                                                                               |
|                            | [`@candlespan/toolbar/navigation`](docs/navigation.md)                                                        | 10                                     | Goes to a date, and back to the latest bar                                                                                                                     |
|                            | [`@candlespan/toolbar/quote`](docs/quote.md)                                                                  | 2                                      | The last price above the chart, and its change since a price that you give                                                                                     |
|                            | [`@candlespan/toolbar/picture`](docs/picture.md)                                                              | 11                                     | A picture of the chart, to copy, to save, and for your page                                                                                                    |
|                            | [`@candlespan/toolbar/more`](docs/more.md)                                                                    | 6                                      | On a phone, a list for the buttons that do not fit                                                                                                             |
| `@candlespan/compare`      | [`@candlespan/compare`](docs/compare.md)                                                                      | 31                                     | Other symbols over that of the chart, in percent                                                                                                               |
| `@candlespan/layouts`      | [`@candlespan/layouts`](docs/layouts.md)                                                                      | 24                                     | Several setups of the charts of your page, with names                                                                                                          |
|                            | [`@candlespan/layouts/linked`](docs/linked-charts.md)                                                         | 4                                      | Several charts that share the symbol, the interval and the crosshair                                                                                           |
| `@candlespan/market-info`  | [`@candlespan/market-info`](docs/market-info.md)                                                              | 13                                     | Whether the market is open, its hours, and what else you know about it                                                                                         |
| `@candlespan/events`       | [`@candlespan/events`](docs/events.md)                                                                        | 21                                     | What a trader has bought and sold, dividends, earnings, splits, news and your own kinds, at their bars                                                         |
| `@candlespan/alerts`       | [`@candlespan/alerts`](docs/alerts.md)                                                                        | 29                                     | The prices a trader waits for, as lines with a bell and a list. Your server watches them, or the open page does                                                |
| `@candlespan/context-menu` | [`@candlespan/context-menu`](docs/context-menu.md)                                                            | 9                                      | A menu with a right click or a long press, with items of the modules and of your page                                                                          |
| `@candlespan/react`        | [`@candlespan/react`](docs/react.md)                                                                          | 2                                      | A React component. No price goes through React                                                                                                                 |
| `@candlespan/vue`          | [`@candlespan/vue`](docs/vue.md)                                                                              | 1                                      | A Vue composable. No price goes through Vue                                                                                                                    |
| `@candlespan/svelte`       | [`@candlespan/svelte`](docs/svelte.md)                                                                        | 1                                      | A Svelte attachment. No price goes through Svelte                                                                                                              |
| `@candlespan/angular`      | [`@candlespan/angular`](docs/angular.md)                                                                      | 2                                      | An Angular component. No price causes change detection                                                                                                         |
| `@candlespan/tradingview`  | [`@candlespan/tradingview`](docs/tradingview.md)                                                              | 8                                      | Uses a datafeed that you have written for the TradingView charting library                                                                                     |

Each number is that part alone beside the first one. They share code, such as the menus and
the rows of the legend, which is in the core once and loads with the first part that needs it.
So together they add less than the sum. All packages have the same version, and a release has
all of them: update them together.

The core and the indicators have more entry points for authors of
[modules](docs/modules.md) and of [indicators](docs/indicators.md#averages-and-windows).

The packages are ESM with types and have no runtime dependencies. With a
bundler that drops unused code, such as Vite, your page has only what you import, and the
numbers above count on that. [Without a bundler](docs/embedding.md#without-a-bundler) the browser loads whole files.
A page can have several charts.

## Modules

Everything besides the candles is a module in the list `modules`. A module can
also be loaded later:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { language } from '@candlespan/core/i18n';
import { pl } from '@candlespan/core/i18n/pl';
import { pl as ofIndicators } from '@candlespan/indicators/i18n/pl';
import { dark, light, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';

const studies = () =>
  import('@candlespan/indicators').then(
    ({ indicators, macd, sma }) => indicators({ available: [sma, macd] }), // what a trader can add
  );

export function show(container: HTMLElement, datafeed: Datafeed) {
  const others = [language(pl, ofIndicators), volume(), studies];
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [theme(light), ...others],
  });
  // One repaint. Nothing is loaded, and the others keep running.
  chart.update({ modules: [theme(dark), ...others] });
}
```

- [Several languages](docs/theme-and-language.md#load-only-the-language-of-the-trader): a plain `import` as above loads a language with your page. With `import()` only the one that the trader picks is loaded.
- [Use modules](docs/using-modules.md): the list, loading later, what `chart.modules` and `chart.ready()` give, and types.
- [Save what a trader sets](docs/saving.md): the indicators, the symbol and the zoom are there again after a reload, in this browser or in an account.
- [Scripts of traders](docs/script-editor.md): an editor for indicators that traders write, [the sandbox](docs/sandbox.md) in which they run, and [your own server](docs/scripts-on-your-server.md) in its place. Experimental.
- [Coding agents](docs/coding-agents.md): a text for your `AGENTS.md`, so that an agent reads the guides of the version that you have.
- [Write a module](docs/modules.md): lines, panes and buttons of your own, from an empty file to a package. The module API is experimental.

## React

```sh
npm install @candlespan/core @candlespan/react
```

`<CandlespanChart symbol="DEMO" interval="1m" datafeed={datafeed} style={{ height: 480 }} />` is a
chart. A changed prop changes the running one, and a new price renders no component.
[React](docs/react.md) begins with a whole `App.tsx`, and shows how to switch the theme, follow the
symbol, call the chart through a `ref` and use it in Next.js.

## Vue

```sh
npm install @candlespan/core @candlespan/vue
```

`useChart(element, () => ({ symbol: symbol.value, interval: '1m', datafeed }))` puts a chart into
an element of your component. When the symbol changes, the running chart gets it, and a new price
renders nothing. [Vue](docs/vue.md) begins with a whole `App.vue`, and shows the rest: volume,
saving, Nuxt, and a component of yours in a panel of the chart.

## Svelte

```sh
npm install @candlespan/core @candlespan/svelte
```

`chartAttachment(() => ({ symbol, interval: '1m', datafeed }))` gives you `attach`, and in Svelte 5
`<div {@attach attach}>` has the chart. When the symbol changes, the running chart gets it, and a
new price is no work for Svelte. [Svelte](docs/svelte.md) begins with a whole `App.svelte`, and
shows the rest: volume, saving, SvelteKit, and a component of yours in a panel of the chart.

## Angular

```sh
npm install @candlespan/core @candlespan/angular
```

`<candlespan-chart [options]="options()" />` is a chart for Angular 20, 21 and 22, with zone.js or
without. When the options change, the running chart gets what is different, and a new price causes
no change detection. [Angular](docs/angular.md) begins with a whole `app.ts`, and shows the rest:
volume, saving, rendering on a server, and a component of yours in a panel of the chart.

## Other frameworks

The chart needs no framework, so it works in all others too. Call `createChart` when the element
is in the page, tell it with `chart.update` what has changed, and call `chart.destroy()` before the
element goes. Keep the chart out of what your framework observes: it cannot draw through a proxy.
Which type the chart has in such a wrapper is in [Types](docs/using-modules.md#types).

## Configuration

What the chart shows and what it reacts to are options, and `update` changes each
of them while the chart runs:

```ts
import type { Chart } from '@candlespan/core';

export function calm(chart: Chart): void {
  chart.update({
    grid: false,
    candles: { width: 0.8 },
    crosshair: { horizontal: false },
    input: { wheel: false }, // the wheel scrolls the page
  });
}
```

[Options and state](docs/options.md) has all of them with their defaults, the
state for `onChange`, the errors for `onError`, the keys of the chart and what a
[screen reader](docs/options.md#accessibility) says. Colors and fonts are in
[Theme and language](docs/theme-and-language.md).

## Browsers

The minimum versions come from compatibility data for the features the library
uses. The library was not run on these old versions.

- Chrome, Edge and Android WebView 100
- Firefox 105
- Safari, iOS and WKWebView 17

Where a browser has no `Temporal` yet, such as Safari before 27.3, a day is picked in
the date field of the browser in place of our calendar.

The chart is drawn with WebGL2. Where a browser has none, or has lost it, the same chart is drawn on a
2D canvas. That needs no setting, and all modules work there too.

In native mobile apps the chart runs in a WebView (iOS 17 or newer).

[Performance](docs/performance.md) has measured times with 100,000 bars, and says what many charts
cost in Firefox.

[Where a chart can stand](docs/embedding.md) is about frames, shadow roots, hidden
tabs, a strict Content Security Policy, which the library works under, and a datafeed over the
messages of an app.

## Examples

To put a chart into your own page, start from the folder of your setup in
[`examples/`](examples/README.md): plain JavaScript, Vite, React, Vue, Svelte or Angular. For a whole
page around the chart, with a header and a dock on a phone, copy a template:
[`ledger`](templates/ledger/README.md) or [`ledger-react`](templates/ledger-react/README.md).

In the repository (Node 22.18 or newer) run `npm install` and `npm run dev`. Then
<http://localhost:5173/examples/gallery/> has a page for each part of the library, with the
code that it needs, and made-up prices. The page that Candlespan is developed with, with live
prices of Binance, is <http://localhost:5173/examples/>. The examples are not part of the library.

## Changes and help

What is new is in the [changelog](CHANGELOG.md). Questions, bugs and ideas go to the issues of
the repository on GitHub. `CONTRIBUTING.md` there says how to run the tests and send a change,
and `SECURITY.md` how to report a vulnerability in private.

## License

[Apache-2.0](LICENSE). Copyright 2026 Candlespan contributors.
