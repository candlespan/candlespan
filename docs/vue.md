# Vue

Candlespan is an open source candlestick chart library, and `@candlespan/vue` is its Vue composable,
`useChart`. It puts a chart of live prices, drawn with WebGL2, into an element of your component. When something changes that its options read, the chart that runs gets it. It needs
Vue 3.5 or newer, which your app has already. No other package needs Vue.

The package is [on npm](https://www.npmjs.com/package/@candlespan/vue), and its [API](https://candlespan.com/api/vue/)
has every name with its type. Your prices come in through a [datafeed](datafeed.md), and
[indicators](indicators.md) and [drawing tools](drawings.md) are modules that you add.

## Install the Vue chart composable

```sh
npm install @candlespan/core @candlespan/vue
```

No app yet? [New project](#new-project) begins with an empty folder.

## Run the complete example

Paste this as the whole `src/App.vue`, or into another component of your app:

```vue
<script setup lang="ts">
import type { Bar, Datafeed } from '@candlespan/core';
import { useChart } from '@candlespan/vue';
import { useTemplateRef } from 'vue';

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

const box = useTemplateRef('box');
useChart(box, () => ({ symbol: 'DEMO', interval: '1m', datafeed }));
</script>

<template>
  <div ref="box" style="height: 480px"></div>
</template>
```

You see DEMO with one-minute candles, and a new price each second.
**Next, connect your data:** [live prices to try it with](#connect-real-prices), or
[your own server](#your-own-server).

The page has the element, so its class, its style and its attributes are yours. Give it a
height: with `min-height` alone the chart has none, and nothing is shown.

### New project

With [Vite](https://vite.dev/guide/), whose guide says which Node it needs:

```sh
npm create --yes vite@latest my-chart -- --template vue-ts --no-interactive
cd my-chart
npm install @candlespan/core @candlespan/vue
```

`--yes` and `--no-interactive` answer the questions of npm and Vite, and the last line installs
Vue and Vite too. Replace the whole `src/App.vue` with the code above, and start it:

```sh
npm run dev
```

Open the address in the terminal. You see DEMO with one-minute candles, and a new price each second.
The style of the template keeps the page at most 1126 pixels wide. For the full width delete
`import './style.css'` in `src/main.ts`. Then [connect your data](#connect-real-prices).

## Connect real prices

The core brings a datafeed with live prices of Binance, one file to copy. It needs no key:

```sh
cp node_modules/@candlespan/core/examples/vue/src/datafeed.ts src/datafeed.ts
```

Then `src/App.vue` is only this:

```vue
<script setup lang="ts">
import { useChart } from '@candlespan/vue';
import { useTemplateRef } from 'vue';
import { createDatafeed } from './datafeed';

const datafeed = createDatafeed(window); // one for all charts of the page

const box = useTemplateRef('box');
useChart(box, () => ({ symbol: 'BTCUSDT', interval: '1m', datafeed }));
</script>

<template>
  <div ref="box" style="height: 480px"></div>
</template>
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

## Change the chart with useChart

With volume, a symbol that a trader can change on the chart too, and a button that calls the chart:

```sh
npm install @candlespan/core @candlespan/vue @candlespan/indicators
```

```vue
<script setup lang="ts">
import type { Datafeed } from '@candlespan/core';
import { volume } from '@candlespan/indicators/volume';
import { useChart } from '@candlespan/vue';
import { ref, useTemplateRef } from 'vue';

const props = defineProps<{ datafeed: Datafeed }>();
const symbol = ref('BTCUSDT');
const modules = [volume()]; // shown when the bars have a `volume`, which those of the first example do not

const box = useTemplateRef('box');
const { chart, state } = useChart(box, () => {
  const given = symbol.value;
  return {
    symbol: given,
    interval: '1m',
    datafeed: props.datafeed,
    modules,
    onChange(state) {
      if (state.symbol !== given) symbol.value = state.symbol; // another one than the chart got: a trader has chosen it there
    },
  };
});
</script>

<template>
  <button @click="symbol = 'ETHUSDT'">ETHUSDT</button>
  <button @click="chart?.modules.volume?.set({ color: 'direction' })">Colored columns</button>
  <span>{{ state?.status }}</span>
  <div ref="box" style="height: 480px"></div>
</template>
```

`useChart(element, getOptions)` takes the ref of the element, or a function that returns it,
and a function that returns the [options](options.md). It returns two refs that you only read:

|         |                                                                                                                              |
| ------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `chart` | The [chart](options.md), typed by its modules. `null` before the element is in the page, after it has left, and on a server. |
| `state` | `chart.state`: symbol, interval, status, `live` and the others, from the start. There is no price in it.                     |

The chart is created once. When something changes that `getOptions` has read, Vue calls it
again, and the chart gets what is different, as `chart.update` does it: another symbol is one
load, another theme or language one repaint, and nothing builds the chart again. Several
changes at once are one. A change of anything else in your component costs nothing.

- **Create `datafeed` and modules outside of `getOptions`.** They are compared by identity. A new datafeed loads all data again, a new module starts from the beginning. One that depends on something is a `computed`: `const datafeed = computed(() => createDatafeed(props.server))`. A module that loads later, `() => import(...)` or `{ title, load }`, belongs outside too. A new list with the same modules in it is no change.
- **Do not read in `getOptions` what the chart changes**, such as `state.value`, when it makes a new datafeed or module there: it would [load without end](#why-does-it-keep-loading-again).
- **Replace an object, do not change it.** Of a `grid` in a `ref`, write a new one: `grid.value = { ...grid.value, vertical: true }`.
- **No `ref` or `reactive` around a datafeed or a module.** Vue would make a proxy of it, and a class with private fields does not work through one. Use a plain variable, `shallowRef`, or `markRaw(createDatafeed(...))` before it goes into a store. The chart itself can go into a store as it is.
- `chart` is there in `onMounted`, and still in `onBeforeUnmount`. For what follows the chart use `watch(chart, (chart, _, onCleanup) => ...)`: its cleanup runs before the chart is destroyed.
- An option counts when it changes. If a module changes the symbol, the chart shows the new one and your ref still has the old one, so keep `state.symbol` as in the example.
- **Take the symbol of `onChange` only if it differs from the one in the same options**, as in the example. `onChange` also reports a new `status` or `live`, and then your page may have just chosen another symbol that the chart does not know yet: compared with that one, the old symbol would come back.
- `onReadout` can come with every frame, so do not put what it gives into a `ref` that a large template reads, see [below](#show-the-last-price-next-to-the-chart).
- **A button of your own acts for the trader, so it calls `set`.** `update` is what the page wants as a default, and does nothing for a trader who has already chosen.
- `useChart` can be called several times in one component, each with an element of its own.

## Use the chart in Nuxt and on other servers

Server rendering (SSR) works: a server renders the empty element, and calls neither `getOptions`
nor the datafeed. The browser takes the element over and draws the chart. What stands in
`<script setup>` runs on the server too, where there is no `window`: write `createDatafeed(globalThis)` there.

A symbol or an interval from the storage of the browser is not known on the server. A
[component that only the browser renders](https://nuxt.com/docs/4.x/api/components/client-only)
is the simplest place for such a chart.

## Save what a trader sets

`localSaved` keeps in the browser what a trader has set, and where they were:

```vue
<script setup lang="ts">
import type { Datafeed } from '@candlespan/core';
import { localSaved, type LastView } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';
import { useChart } from '@candlespan/vue';
import { shallowRef, useTemplateRef } from 'vue';

const props = defineProps<{ userId: string; datafeed: Datafeed }>();
const mine = localSaved(props.userId, 'main');
const at = shallowRef<LastView>(mine.last ?? { symbol: 'DEMO', interval: '1m' });
const modules = [volume()];

const box = useTemplateRef('box');
useChart(box, () => ({
  symbol: at.value.symbol,
  interval: at.value.interval,
  barWidth: at.value.barWidth,
  datafeed: props.datafeed,
  modules,
  saved: mine.saved,
  onSave: mine.save,
  onChange(state) {
    mine.moved(state);
    at.value = state;
  },
}));
</script>

<template>
  <div ref="box" style="height: 480px"></div>
</template>
```

- **A chart belongs to one user.** Give the component around it `:key="userId"`, so the next user gets a new one, who otherwise goes on with the settings of the one before.
- `saved` and `barWidth` count when the chart is made. Later ones change nothing: `chart.value.open(saved)` shows another text.
- Without `onSave` the chart remembers what has changed. An `onSave` that comes later gets all of it. If it throws, `onError` hears of it, and the next change is told together with this one.
- To store on your own server, hand over your own `saved` and `onSave`, see [A place of your own](saving.md#a-place-of-your-own).

## Show the last price next to the chart

`onReadout` has the last price that the chart shows, and says whether it is live. Write it to the
element, so that no component renders for a price:

```vue
<script setup lang="ts">
import type { Datafeed, Readout } from '@candlespan/core';
import { useChart } from '@candlespan/vue';
import { useTemplateRef } from 'vue';

const props = defineProps<{ symbol: string; datafeed: Datafeed }>();
const price = useTemplateRef('price');
const box = useTemplateRef('box');

function onReadout(readout: Readout | null) {
  if (price.value) price.value.textContent = readout && `${readout.last.text}${readout.live ? '' : ' (not live)'}`;
}
useChart(box, () => ({ symbol: props.symbol, interval: '1m', datafeed: props.datafeed, onReadout }));
</script>

<template>
  <p ref="price"></p>
  <div ref="box" style="height: 480px"></div>
</template>
```

What it does while nobody sees the chart is in
[The last price for your page](datafeed.md#the-last-price-for-your-page).

## Put a Vue component into a panel or a dialog

`useChartContent` turns a component of yours into the `content` of a
[panel or a dialog](custom-panel-and-dialog.md). The component gets `chart`, and `useChartState`
follows its symbol:

```vue
<!-- News.vue -->
<script setup lang="ts">
import { useChartState, type CustomChart } from '@candlespan/vue';

const props = defineProps<{ chart: CustomChart }>();
const state = useChartState(props.chart);
</script>

<template>
  <p>News about {{ state.symbol }}</p>
</template>
```

```vue
<script setup lang="ts">
import type { Datafeed } from '@candlespan/core';
import { customPanel } from '@candlespan/core/custom-panel';
import { useChart, useChartContent } from '@candlespan/vue';
import { useTemplateRef } from 'vue';
import News from './News.vue';

const props = defineProps<{ datafeed: Datafeed }>();
const { content, Outlet } = useChartContent(News);
const modules = [customPanel({ name: 'news', title: 'News', content })];

const box = useTemplateRef('box');
useChart(box, () => ({ symbol: 'DEMO', interval: '1m', datafeed: props.datafeed, modules }));
</script>

<template>
  <div ref="box" style="height: 480px"></div>
  <Outlet />
</template>
```

- `<Outlet />` can go anywhere into your template, and without it the panel stays empty. The component finds what is provided at that place, such as your store or your router.
- The component is mounted when the panel opens and unmounted when it closes, or with the chart. With `keep: true` it stays while the panel is closed.
- In a dialog the first field gets the focus, also when the component loads later.
- `chart` is what every [content](custom-panel-and-dialog.md#the-content) gets.
- If the component throws while it is set up, rendered or updated, only the panel shows that, with a button to try again, and `onError` hears of it. An error in a handler of an event, such as `@click`, goes to your app as always, and the panel stays with all that was typed.

## When something is not right

[What you see, and what to do](datafeed.md#what-you-see-and-what-to-do) explains what the chart itself says.
The answers here are about the Vue code around it.

### Why does it keep loading again?

- **The datafeed or a module is made in `getOptions`.** Each call then makes a new one, and a new datafeed loads all data again. Create them [outside of it](#change-the-chart-with-usechart).
- **It is a loop.** `getOptions` makes a new datafeed and reads what the chart changes, such as `state.value`: a new datafeed changes the status, and that goes on without end. The same happens when a component around this one makes a new datafeed for its prop whenever the chart tells it a status. Nothing slows such a loop down.
- **The chart was away.** One that you hide with `v-show` stays, and so does one in `KeepAlive`, with its live data. With `v-if` it is destroyed with its element, and a new one is created when that is there again.

### Why is the chart blank?

- **No height.** With `min-height` alone the chart has none, and the console says so. [Height](embedding.md#height) shows what to write, also in a flex column.
- **An option that the chart refuses**, for example an unknown `timezone` or an empty `symbol`. The error reaches `onErrorCaptured` and `app.config.errorHandler`. The chart stays as it was until the options are good again. An option with a wrong name is refused too, and TypeScript does not find that one inside of a function. If the symbol is not known yet, leave the element out with `v-if="symbol"`: without it nobody calls `getOptions`.
- **No WebGL2.** The chart says "WebGL2 is not available in this browser" then. It needs a [newer browser](../README.md#browsers), or one with hardware acceleration turned on.
