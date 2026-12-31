# React

Candlespan is an open source stock and candlestick chart library, and `@candlespan/react` is its React
component, `<CandlespanChart>`. It draws live prices with WebGL2. Its props are
the options of the chart, and a changed prop changes the chart that runs. It needs React 18 or 19
with `react-dom`, which your app has already. No other package needs React.

The package is [on npm](https://www.npmjs.com/package/@candlespan/react), and its [API](https://candlespan.com/api/react/)
has every name with its type. Your prices come in through a [datafeed](datafeed.md), and
[indicators](indicators.md) and [drawing tools](drawings.md) are modules that you add.

## Install the React chart component

```sh
npm install @candlespan/core @candlespan/react
```

No app yet? [New project](#new-project) begins with an empty folder.

## Run the complete example

Paste this as the whole `src/App.tsx`, or into another component of your app:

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

You see DEMO with one-minute candles, and a new price each second.
**Next, connect your data:** [live prices to try it with](#connect-real-prices), or
[your own server](#your-own-server).

### New project

With [Vite](https://vite.dev/guide/), whose guide says which Node it needs:

```sh
npm create --yes vite@latest my-chart -- --template react-ts --no-interactive
cd my-chart
npm install @candlespan/core @candlespan/react
```

`--yes` and `--no-interactive` answer the questions of npm and Vite, and the last line installs
React and Vite too. Replace the whole `src/App.tsx` with the code above, and start it:

```sh
npm run dev
```

Open the address in the terminal. You see DEMO with one-minute candles, and a new price each second.
The style of the template keeps the page at most 1126 pixels wide. For the full width delete
`import './index.css'` in `src/main.tsx`. Then [connect your data](#connect-real-prices).

## Connect real prices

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
terms.** A pair that is halted while the page is open still looks live, see
[what to know before you copy it](../examples/README.md#moving-a-folder-into-your-own-project).

### Your own server

Copy this file in place of the one above:

```sh
cp node_modules/@candlespan/core/examples/websocket/datafeed.ts src/datafeed.ts
```

The import stays, but this `createDatafeed` takes the address of your server:
`createDatafeed('https://prices.example')`. Its first lines say what it expects of the server.
[See what happens when the socket reconnects](https://candlespan.com/examples/websocket-reconnect/), with a server to try it on.
Change `BTCUSDT` to a symbol that your server knows, and read the
[rules for a datafeed](datafeed.md#rules).

## Change the chart with props

With volume and a theme that switches. `onChange` keeps `symbol` right when something on the chart
can change it, such as the [symbol search](symbol-search.md):

```sh
npm install @candlespan/core @candlespan/react @candlespan/indicators
```

```tsx
import type { Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { dark, light, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';
import { useMemo, useState } from 'react';

const columns = volume(); // shown when the bars have a `volume`, which those of the first example do not

export function PriceChart({ datafeed, isDark }: { datafeed: Datafeed; isDark: boolean }) {
  const [symbol, setSymbol] = useState('BTCUSDT');
  const modules = useMemo(() => [theme(isDark ? dark : light), columns], [isDark]);
  return (
    <CandlespanChart
      symbol={symbol}
      interval="1m"
      datafeed={datafeed}
      modules={modules}
      onChange={(state) => {
        if (state.symbol !== symbol) setSymbol(state.symbol);
      }}
      style={{ height: 480 }}
    />
  );
}
```

Without a theme the chart is dark.

The component renders one `div`, which gets `className` and `style`. Give it a
height: with `min-height` alone the chart has none, and nothing is shown. All
other props are the [options](options.md), and one that you leave out has its
default. A prop that is no option throws. Only names with a hyphen, such as
`data-testid` or `aria-label`, are ignored: they do not reach the page, so put
them on an element of your own around the chart.

The chart is created once. A changed prop does what `chart.update` does with
it: another symbol is one load, another theme or language one repaint, and nothing
builds the chart again. A render in which no option has changed costs nothing.
Prices go from the datafeed straight to the chart, so a new price renders no
component. How your page gets them is [below](#show-the-last-price-next-to-the-chart).

- **Create `datafeed` and modules outside of the component or with `useMemo`.** They are compared by identity. A datafeed that depends on something is `useMemo(() => createDatafeed(server), [server])`. A new one loads all data again, a new module starts from the beginning. A new list with the same modules in it is no change. Keep a function that loads a module, an entry `{ title, load }` and a `format` outside too. `onChange` and `onError` can be written inline. What happens otherwise is in [Why does it keep loading again?](#why-does-it-keep-loading-again)
- `onReadout` can come with every frame, so do not put what it gives into the state of a component around the chart. Write it to an element through a ref, or keep it in the state of a small component of its own.
- A prop counts when it changes. If a module changes the symbol, the chart shows the new one and your prop still has the old one, so keep `state.symbol` as in the example. Set it at once, not in a transition or after a request, and send it to a router or a server from there. A symbol that comes back late replaces a newer one, and then the two can take turns without end.
- Compare before you set it, as in the example. `onChange` also reports a new `status` or `live`, and then `state.symbol` is the one that the chart still has. Your page may have just chosen another symbol that React has not rendered yet, for example in a transition or after a message from a socket. Setting the old one would undo that.

`ref` gives you the chart, typed by its modules, and `null` when it leaves the
page. It is there before `useEffect` runs in the components around the chart, but
not yet in `useLayoutEffect`. A component next to the chart, such as a toolbar,
gets it from state: `const [chart, setChart] = useState<Chart | null>(null)` and
`ref={setChart}`. `onChange` starts with the first change, so the state before
that comes from the ref.

```tsx
import type { Chart, Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { volume } from '@candlespan/indicators/volume';
import { useRef } from 'react';

const modules = [volume()];

export function Panel({ datafeed }: { datafeed: Datafeed }) {
  const chart = useRef<Chart<(typeof modules)[number]>>(null); // or useRef<Chart>(null) without the types of the modules
  return (
    <>
      <button onClick={() => chart.current?.reload()}>Reload</button>
      <button onClick={() => chart.current?.modules.volume?.set({ color: 'direction' })}>Colored columns</button>
      <CandlespanChart
        ref={chart}
        symbol="DEMO"
        interval="1m"
        datafeed={datafeed}
        modules={modules}
        style={{ height: 480 }}
      />
    </>
  );
}
```

- **A button of your own acts for the trader, so it calls `set`.** `update` is what the page wants as a default, and does nothing for a trader who has already chosen. So does another `volume({ color })` in `modules`.
- **On a server** the component renders an empty `div`, see [Next.js](#use-the-chart-in-nextjs).
- A chart in a window that your page has opened, through `createPortal(..., opened.document.body)`, goes on while the page itself is hidden. Menus, the symbol search and dragging do not work completely there yet, see [In another window](options.md#in-another-window).
- The chart keeps what a trader changes, such as the list of indicators, so the module itself can stay the same: see [Save what a trader sets](#save-what-a-trader-sets). Never put a stored list into the dependencies of `useMemo`: each change by the trader would then replace the module and close the form in which the trader is typing.
- While something in the same `Suspense` suspends, React hands on no new props. Give the chart a boundary of its own if it should not wait.

## Use the chart in Next.js

Server rendering (SSR) works. A server component cannot hand over a datafeed or a module, because
they have functions. So create them in a client component of your own, next to the chart, and give
that only texts and numbers. This is `app/price-chart.tsx`, with the file of [Real prices](#connect-real-prices) beside it:

```tsx
'use client';

import { CandlespanChart } from '@candlespan/react';
import { createDatafeed } from './datafeed';

// This line runs on the server too, where there is no `window`. Nothing is asked for there.
const datafeed = createDatafeed(globalThis);

export function PriceChart({ symbol }: { symbol: string }) {
  return <CandlespanChart symbol={symbol} interval="1m" datafeed={datafeed} style={{ height: 480 }} />;
}
```

A page that is a server component shows it with `<PriceChart symbol="BTCUSDT" />`. The server
sends an empty `div` with its height, and the browser draws the chart.

## Save what a trader sets

`localSaved` keeps in the browser what a trader has set, and where they were:

```tsx
import type { Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { localSaved, type LastView } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';
import { useMemo, useState } from 'react';

const modules = [volume()];

export function Page({ userId, datafeed }: { userId: string; datafeed: Datafeed }) {
  return <TraderChart key={userId} userId={userId} datafeed={datafeed} />;
}

function TraderChart({ userId, datafeed }: { userId: string; datafeed: Datafeed }) {
  const mine = useMemo(() => localSaved(userId, 'main'), [userId]);
  const [at, setAt] = useState<LastView>(() => mine.last ?? { symbol: 'DEMO', interval: '1m' });
  return (
    <CandlespanChart
      symbol={at.symbol}
      interval={at.interval}
      barWidth={at.barWidth}
      datafeed={datafeed}
      modules={modules}
      saved={mine.saved}
      onSave={mine.save}
      onChange={(state) => {
        mine.moved(state);
        setAt(state);
      }}
      style={{ height: 480 }}
    />
  );
}
```

- **A chart belongs to one user.** `key={userId}` makes a new one for the next user, who otherwise goes on with the settings of the one before.
- `saved` and `barWidth` count when the chart is made. Later ones change nothing, so a new object in every render is fine. A chart that `StrictMode` or an `Activity` makes anew goes on with what the last one had.
- Without `onSave` the chart remembers what has changed. An `onSave` that comes later gets all of it.
- A server knows neither the settings nor the last symbol. The component renders an empty `div` there, but a heading with `at.symbol` would differ from the one in the browser: render `TraderChart` only in the browser if it has one.
- To store on your own server, hand over your own `saved` and `onSave`, see [A place of your own](saving.md#a-place-of-your-own).

## Show the last price next to the chart

`onReadout` has the last price that the chart shows, and says whether it is live. Write it to an
element through a ref, so that no component renders for a price:

```tsx
import type { Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { useRef } from 'react';

export function ChartWithPrice({ symbol, datafeed }: { symbol: string; datafeed: Datafeed }) {
  const price = useRef<HTMLParagraphElement>(null);
  return (
    <>
      <p ref={price} />
      <CandlespanChart
        symbol={symbol}
        interval="1m"
        datafeed={datafeed}
        onReadout={(readout) => {
          if (price.current)
            price.current.textContent = readout && `${readout.last.text}${readout.live ? '' : ' (not live)'}`;
        }}
        style={{ height: 480 }}
      />
    </>
  );
}
```

What it does while nobody sees the chart is in
[The last price for your page](datafeed.md#the-last-price-for-your-page).

## Show which dates are in sight

[`view`](view.md) tells of each pan and zoom, up to once per frame, and no component renders for it by
itself. Write it to an element through a ref:

```tsx
import type { Chart, Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { view } from '@candlespan/core/view';
import { useEffect, useRef, useState } from 'react';

const modules = [view()];
const day = (time: number) => new Date(time).toISOString().slice(0, 10);

export function ChartWithRange({ datafeed }: { datafeed: Datafeed }) {
  const [chart, setChart] = useState<Chart<(typeof modules)[number]> | null>(null);
  const label = useRef<HTMLParagraphElement>(null);
  useEffect(
    () =>
      chart?.modules.view?.times.watch((now) => {
        if (label.current) label.current.textContent = now ? `${day(now.from)} to ${day(now.to)}` : '';
      }),
    [chart],
  );
  return (
    <>
      <p ref={label} />
      <CandlespanChart
        ref={setChart}
        symbol="DEMO"
        interval="1D"
        datafeed={datafeed}
        modules={modules}
        style={{ height: 480 }}
      />
    </>
  );
}
```

A table of the bars can keep them in the state of its own small component. The state of a component
around the chart is the wrong place: it would render with every price.

## Put a React component into a panel or a dialog

`useChartContent` turns a component of yours into the `content` of a
[panel or a dialog](custom-panel-and-dialog.md):

```tsx
import type { Datafeed } from '@candlespan/core';
import { customPanel } from '@candlespan/core/custom-panel';
import { CandlespanChart, useChartContent, useChartState, type CustomChart } from '@candlespan/react';
import { useMemo } from 'react';

function News({ chart }: { chart: CustomChart }) {
  const { symbol } = useChartState(chart);
  return <p>News about {symbol}</p>;
}

export function ChartWithNews({ datafeed }: { datafeed: Datafeed }) {
  const [content, portal] = useChartContent((chart) => <News chart={chart} />);
  const modules = useMemo(() => [customPanel({ name: 'news', title: 'News', content })], [content]);
  return (
    <>
      <CandlespanChart symbol="DEMO" interval="1m" datafeed={datafeed} modules={modules} style={{ height: 480 }} />
      {portal}
    </>
  );
}
```

- `portal` can go anywhere into your JSX. The component finds the contexts of that place, such as your store or your router.
- `content` stays the same, so the chart and the panel are not built again when your page renders. The component gets new props then, as anywhere else.
- The component is mounted when the panel opens and unmounted when it closes, or with the chart. With `keep: true` it stays while the panel is closed.
- `useChartState(chart)` gives symbol, interval and the others, and renders the component when they change. `chart` is what every [content](custom-panel-and-dialog.md#the-content) gets.
- If the component throws while it renders, only the panel shows that, with a button to try again, and `onError` hears of it.

## Load modules later

The chart says itself what is missing, with the title of the entry. If your page
has to know too, wait for `chart.ready()`:

```tsx
import type { Chart, Datafeed } from '@candlespan/core';
import { CandlespanChart } from '@candlespan/react';
import { useEffect, useState } from 'react';

const lazyModules = () => [
  { title: 'Volume', load: () => import('@candlespan/indicators/volume').then(({ volume }) => volume()) },
];

export function LazyChart({ datafeed }: { datafeed: Datafeed }) {
  const [chart, setChart] = useState<Chart | null>(null);
  const [modules, setModules] = useState(lazyModules);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let isOld = false;
    const tell = (next: typeof status) => void (isOld || setStatus(next));
    const fail = () => tell('failed');
    tell('loading');
    // Not at once: with five new lists within 10 seconds the chart would let the newest one wait.
    chart?.ready().then(
      () => tell('ready'),
      (error: Error) => error.name === 'AbortError' || setTimeout(fail, 3000),
    );
    return () => void (isOld = true);
  }, [chart, modules]); // once for each list: while a failed module is in it, every call rejects

  return (
    <>
      {status === 'failed' && <button onClick={() => setModules(lazyModules)}>Load the volume again</button>}
      <CandlespanChart
        ref={setChart}
        symbol="DEMO"
        interval="1m"
        datafeed={datafeed}
        modules={modules}
        style={{ height: 480 }}
      />
    </>
  );
}
```

It rejects with an `AbortError` when the chart leaves the page before its modules
are there, which `StrictMode` causes on every mount. While a new list waits for 2
seconds, as said [below](#why-does-it-keep-loading-again), the chart still has the old one, and `ready()` tells of
that. The sample offers its button 3 seconds after a failure, so it never gets there.

## When something is not right

[What you see, and what to do](datafeed.md#what-you-see-and-what-to-do) explains what the chart itself says.
The answers here are about the React code around it.

### Why does the history load twice?

- **`StrictMode`** mounts everything twice in development, so there are two charts for a moment. The first one is gone at once, and its request is aborted: your datafeed gets `resolveSymbol` twice, but only one chart goes on to load the history.
- **A first render with a default.** If `symbol` or `interval` comes from the storage of the browser, render the chart once you have read it: a first render with a default already asks your datafeed.
- **It may be another request.** One with `before` is for older bars. One with a `limit` of 100 looks for [missed bars](datafeed.md#gaps), for example when no live bar has come 1 second after `subscribeBars`.

### Why does it keep loading again?

- **The datafeed is a new one in every render.** Create it [outside of the component or with `useMemo`](#change-the-chart-with-props). When it changes five times within 10 seconds, the console says so once, and from then on the component waits before it asks the newest datafeed for anything: 1 second, then 2, 4 and up to 30. The chart says "Not live" meanwhile. After 10 seconds without a change, or twice the last pause if that is longer, changes are free again. A datafeed that changes together with `symbol` or `interval` does not count, so one datafeed per exchange or per symbol is fine.
- **A module is a new one in every render.** The console gives the same warning for five new lists of `modules` within 10 seconds. Up to then every new list counts at once, also a "Try again" after a failure. From the fifth on a list that follows a failure (`module-failed` or `module-error`) waits: the chart keeps the list it has and takes the newest one 2 seconds later. Otherwise a page that renders for every error would ask your server for a missing file again and again.
- **A loader or a `format` is written inline.** A loader, `() => import(...)` or `{ title, load }`, then loads its module on every render, and without end if the page keeps in its state what `onError` or `onChange` gives it. A `format` draws the chart again on every render, and without end if it throws for a price and the page keeps the error in its state. Keep it in a variable or in `useCallback`.
- **React makes a new chart every time.** It does so when the component around the chart is defined inside another component, or has a `key` that changes with your state. Together with `onChange` that never ends, and the console says nothing about it.
- **The chart was away.** One in a hidden `Activity`, or one that you render only under a condition, is destroyed, which ends its live data, and a new one is created when it is shown. One that you hide with `display: none` stays.

### Why is the chart blank?

- **No height.** With `min-height` alone the chart has none, and the console says so. [Height](embedding.md#height) shows what to write, also in a flex column.
- **A Content Security Policy that forbids inline styles.** In a page from a server the browser drops the `style` of the `div`, and React does not set it again. Set the height with `className`.
- **An option that the chart refuses**, for example an unknown `timezone` or an empty `symbol`. What `createChart` or `update` throws reaches the nearest error boundary, and without one React takes away all that it has rendered. So do not pass `symbol=""` until your data is there: render the chart when the symbol is known, `{symbol && <CandlespanChart symbol={symbol} ... />}`.
- **No WebGL2.** The chart says "WebGL2 is not available in this browser" then. It needs a [newer browser](../README.md#browsers), or one with hardware acceleration turned on.
