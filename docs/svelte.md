# Svelte

Candlespan is an open source candlestick chart library, and `@candlespan/svelte` is its Svelte
attachment. It puts a chart of live prices, drawn with WebGL2, into an element of your component. When something changes that its options read, the chart that runs gets it. It needs
Svelte 5.32 or newer, which your app has already. No other package needs Svelte.

The package is [on npm](https://www.npmjs.com/package/@candlespan/svelte), and its [API](https://candlespan.com/api/svelte/)
has every name with its type. Your prices come in through a [datafeed](datafeed.md), and
[indicators](indicators.md) and [drawing tools](drawings.md) are modules that you add.

## Install the Svelte chart attachment

```sh
npm install @candlespan/core @candlespan/svelte
```

No app yet? [New project](#new-project) begins with an empty folder.

## Run the complete example

Paste this as the whole `src/App.svelte`, or into another component of your app:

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

You see DEMO with one-minute candles, and a new price each second.
**Next, connect your data:** [live prices to try it with](#connect-real-prices), or
[your own server](#your-own-server).

The page has the element, so its class, its style and its attributes are yours. Give it a
height: with `min-height` alone the chart has none, and nothing is shown.

### New project

With [Vite](https://vite.dev/guide/), whose guide says which Node it needs:

```sh
npm create --yes vite@latest my-chart -- --template svelte-ts --no-interactive
cd my-chart
npm install @candlespan/core @candlespan/svelte
```

`--yes` and `--no-interactive` answer the questions of npm and Vite, and the last line installs
Svelte and Vite too. Replace the whole `src/App.svelte` with the code above, and start it:

```sh
npm run dev
```

Open the address in the terminal. You see DEMO with one-minute candles, and a new price each second.
The style of the template keeps the page at most 1126 pixels wide. For the full width delete
`import './app.css'` in `src/main.ts`. Then [connect your data](#connect-real-prices).

## Connect real prices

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
terms.** A pair that is halted while the page is open still looks live, see
[what to know before you copy it](../examples/README.md#moving-a-folder-into-your-own-project).

### Your own server

Copy this file in place of the one above:

```sh
cp node_modules/@candlespan/core/examples/websocket/datafeed.ts src/datafeed.ts
```

The import stays, but this `createDatafeed` takes the address of your server:
`createDatafeed('https://prices.example')`. Its first lines say what it expects of the server.
Change `BTCUSDT` to a symbol that your server knows, and read the
[rules for a datafeed](datafeed.md#rules).

## Change the chart with chartAttachment

With volume, a symbol that a trader can change on the chart too, and a button that calls the chart:

```sh
npm install @candlespan/core @candlespan/svelte @candlespan/indicators
```

```svelte
<script lang="ts">
  import type { Datafeed } from '@candlespan/core';
  import { volume } from '@candlespan/indicators/volume';
  import { chartAttachment } from '@candlespan/svelte';

  let { datafeed }: { datafeed: Datafeed } = $props();
  let symbol = $state('BTCUSDT');
  const modules = [volume()]; // shown when the bars have a `volume`, which those of the first example do not

  const {
    attach,
    chart,
    state: now,
  } = chartAttachment(() => {
    const given = symbol;
    return {
      symbol: given,
      interval: '1m',
      datafeed,
      modules,
      onChange(state) {
        if (state.symbol !== given) symbol = state.symbol; // another one than the chart got: a trader has chosen it there
      },
    };
  });
</script>

<button onclick={() => (symbol = 'ETHUSDT')}>ETHUSDT</button>
<button onclick={() => $chart?.modules.volume?.set({ color: 'direction' })}>Colored columns</button>
<span>{$now?.status}</span>
<div style="height: 480px" {@attach attach}></div>
```

`chartAttachment(getOptions)` takes a function that returns the [options](options.md), and gives you:

|          |                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `attach` | What goes onto the element, with `{@attach attach}`. For one element at a time: a second chart needs a `chartAttachment` of its own.      |
| `chart`  | A store with the [chart](options.md), typed by its modules. `null` before the element is in the page, after it has left, and on a server. |
| `state`  | A store with `chart.state`: symbol, interval, status, `live` and the others, from the start. There is no price in it.                     |

**Give `state` another name**, such as `now` above. `$state` is a rune of Svelte, so a store with
that name cannot be read with a `$`.

The chart is created once. When something changes that `getOptions` has read, Svelte calls it
again, and the chart gets what is different, as `chart.update` does it: another symbol is one
load, another theme or language one repaint, and nothing builds the chart again. Several
changes at once are one. A change of anything else in your component costs nothing.

- **Create `datafeed` and modules outside of `getOptions`.** They are compared by identity. A new datafeed loads all data again, a new module starts from the beginning. One that depends on something is a `$derived`: `const datafeed = $derived(createDatafeed(server))`. A module that loads later, `() => import(...)` or `{ title, load }`, belongs outside too. A new list with the same modules in it is no change. For a new element Svelte calls `getOptions` twice, so it should do nothing but return the options.
- **Do not read in `getOptions` what the chart changes**, such as `$now`, when it makes a new datafeed or module there: it would [load without end](#why-does-it-keep-loading-again).
- **Replace an object, do not change it.** `grid.vertical = true` does not reach the chart, also with `$state`. `grid = { ...grid, vertical: true }` does. A list in `$state` can change: `modules.push(volume())` is enough, and with `$state.raw` it is `modules = [...modules, volume()]`.
- **Use a plain variable or `$state.raw` for a datafeed and for modules.** `$state` makes a proxy of a plain object and of each one in a list. The chart works with those of our packages in such a proxy too, but it is another object than the one that you have put in, and all that is read in it takes longer.
- `chart` is there in `onMount`. For what follows the chart use `$effect(() => $chart?.modules.view?.times.watch(...))`: it runs again for another chart.
- An option counts when it changes. If a module changes the symbol, the chart shows the new one and your state still has the old one, so keep `state.symbol` as in the example.
- **Take the symbol of `onChange` only if it differs from the one in the same options**, as in the example. `onChange` also reports a new `status` or `live`, and then your page may have just chosen another symbol that the chart does not know yet: compared with that one, the old symbol would come back.
- `onReadout` can come with every frame, so do not put what it gives into a `$state` that a large template reads, see [below](#show-the-last-price-next-to-the-chart).
- **A button of your own acts for the trader, so it calls `set`.** `update` is what the page wants as a default, and does nothing for a trader who has already chosen.
- While an element fades out with `out:` or `transition:`, its chart is still there. `onChange`, `onReadout` and the two stores have the one that came after it, and this one again if Svelte brings it back. `onSave` and `onError` hear of both.
- `{@attach (element) => createChart(element, { symbol, ... }).destroy}` without this package builds another chart for every new symbol.

## Use the chart in SvelteKit and on other servers

Server rendering (SSR) works: a server renders the empty element, and calls neither `getOptions`
nor the datafeed. The browser takes the element over and draws the chart. What stands in
`<script>` runs on the server too, where there is no `window`: write `createDatafeed(globalThis)` there, as above.

A symbol or an interval from the storage of the browser is not known on the server. For a page
with such a chart [turn the server rendering off](https://svelte.dev/docs/kit/page-options#ssr):
`export const ssr = false` in its `+page.ts`.

## Save what a trader sets

`localSaved` keeps in the browser what a trader has set, and where they were:

```svelte
<script lang="ts">
  import type { Datafeed } from '@candlespan/core';
  import { localSaved, type LastView } from '@candlespan/core/storage';
  import { volume } from '@candlespan/indicators/volume';
  import { chartAttachment } from '@candlespan/svelte';
  import { untrack } from 'svelte';

  let { userId, datafeed }: { userId: string; datafeed: Datafeed } = $props();
  const mine = untrack(() => localSaved(userId, 'main'));
  let at = $state.raw<LastView>(mine.last ?? { symbol: 'DEMO', interval: '1m' });
  const modules = [volume()];

  const { attach } = chartAttachment(() => ({
    symbol: at.symbol,
    interval: at.interval,
    barWidth: at.barWidth,
    datafeed,
    modules,
    saved: mine.saved,
    onSave: mine.save,
    onChange(state) {
      mine.moved(state);
      at = state;
    },
  }));
</script>

<div style="height: 480px" {@attach attach}></div>
```

- **A chart belongs to one user.** Put the component into `{#key userId}`, so the next user gets a new one, who otherwise goes on with the settings of the one before. With that `userId` never changes inside of it, which `untrack` tells Svelte.
- `saved` and `barWidth` count when the chart is made. Later ones change nothing: `$chart.open(saved)` shows another text.
- Without `onSave` the chart remembers what has changed. An `onSave` that comes later gets all of it. If it throws, `onError` hears of it, and the next change is told together with this one.
- To store on your own server, hand over your own `saved` and `onSave`, see [A place of your own](saving.md#a-place-of-your-own).

## Show the last price next to the chart

`onReadout` has the last price that the chart shows, and says whether it is live. Write it to the
element, so that Svelte has nothing to do for a price:

```svelte
<script lang="ts">
  import type { Datafeed, Readout } from '@candlespan/core';
  import { chartAttachment } from '@candlespan/svelte';

  let { symbol, datafeed }: { symbol: string; datafeed: Datafeed } = $props();
  let price: HTMLParagraphElement | undefined = $state();

  function onReadout(readout: Readout | null) {
    if (price) price.textContent = readout && `${readout.last.text}${readout.live ? '' : ' (not live)'}`;
  }
  const { attach } = chartAttachment(() => ({ symbol, interval: '1m', datafeed, onReadout }));
</script>

<p bind:this={price}></p>
<div style="height: 480px" {@attach attach}></div>
```

What it does while nobody sees the chart is in
[The last price for your page](datafeed.md#the-last-price-for-your-page).

## Put a Svelte component into a panel or a dialog

`chartContent` turns a component of yours into the `content` of a
[panel or a dialog](custom-panel-and-dialog.md). The component gets `chart`, and `chartState` is a
store with its symbol and the rest of its state:

```svelte
<!-- News.svelte -->
<script lang="ts">
  import { chartState, type CustomChart } from '@candlespan/svelte';

  let { chart }: { chart: CustomChart } = $props();
  const now = $derived(chartState(chart));
</script>

<p>News about {$now.symbol}</p>
```

```svelte
<script lang="ts">
  import type { Datafeed } from '@candlespan/core';
  import { customPanel } from '@candlespan/core/custom-panel';
  import { chartAttachment, chartContent } from '@candlespan/svelte';
  import News from './News.svelte';

  let { datafeed }: { datafeed: Datafeed } = $props();
  const modules = [customPanel({ name: 'news', title: 'News', content: chartContent(News) })];
  const { attach } = chartAttachment(() => ({ symbol: 'DEMO', interval: '1m', datafeed, modules }));
</script>

<div style="height: 480px" {@attach attach}></div>
```

- Call `chartContent` in the `<script>` of a component, as `getContext`: yours finds the contexts of that place, such as your store.
- The component is mounted when the panel opens and unmounted when it closes, or with the chart. With `keep: true` it stays while the panel is closed.
- In a dialog the first field gets the focus.
- `chart` is what every [content](custom-panel-and-dialog.md#the-content) gets.
- If the component throws while it is mounted, only the panel shows that, with a button to try again, and `onError` hears of it. An error that comes later, such as one in a `$derived`, needs a boundary, which only a component can have. So give `chartContent` one of these around yours:

```svelte
<!-- SafeNews.svelte -->
<script lang="ts">
  import type { CustomChart } from '@candlespan/svelte';
  import News from './News.svelte';

  let { chart }: { chart: CustomChart } = $props();
</script>

<svelte:boundary onerror={(error) => chart.fail(error)}>
  <News {chart} />
</svelte:boundary>
```

## When something is not right

[What you see, and what to do](datafeed.md#what-you-see-and-what-to-do) explains what the chart itself says.
The answers here are about the Svelte code around it.

### Why does it keep loading again?

- **The datafeed or a module is made in `getOptions`.** Each call then makes a new one, and a new datafeed loads all data again. Create them [outside of it](#change-the-chart-with-chartattachment).
- **It is a loop.** `getOptions` makes a new datafeed and reads what the chart changes, such as `$now`: a new datafeed changes the status, and that goes on without end. The same happens when a component around this one makes a new datafeed for its prop whenever the chart tells it a status.
- **The chart was away.** One that you hide with `display: none` stays, with its live data. With `{#if}` it is destroyed with its element, and a new one is created when that is there again.

### Why is the chart blank?

- **No height.** With `min-height` alone the chart has none, and the console says so. [Height](embedding.md#height) shows what to write, also in a flex column.
- **An option that the chart refuses**, for example an unknown `timezone` or an empty `symbol`. This is an error of the component. A [`<svelte:boundary>`](https://svelte.dev/docs/svelte/svelte-boundary) around it takes the component away and shows what you have for that. Without one the error is in the console, and the chart stays as it was until the options are good again. An option with a wrong name is refused too, and TypeScript does not find that one inside of a function. If the symbol is not known yet, leave the element out with `{#if symbol}`: without it nobody calls `getOptions`.
- **No WebGL2.** The chart says "WebGL2 is not available in this browser" then. It needs a [newer browser](../README.md#browsers), or one with hardware acceleration turned on.
