# Where a chart can stand

A chart fills an element of yours and follows its size, also while a trader drags
a splitter next to it. A trader who has scrolled back keeps the place.

## Height

The element needs a height. With `min-height` alone it has none for what is in it,
and the chart stays empty: the console says so then. In a flex column give the
element `flex: 1; min-height: 0`, and the page a height, such as `height: 100dvh`.

## Hidden

While its element is hidden, for example in a tab of your page, a chart loads,
subscribes and stays `live`, and its picture is right when it shows. To save the
requests, create it when the tab opens for the first time. What a
[module](modules.md#what-the-chart-calls-and-when) calculates stands still
meanwhile, because nothing is drawn, and so does a
[price that your page shows elsewhere](datafeed.md#the-last-price-for-your-page).

## Without a bundler

Without a bundler the browser finds the packages through an import map, with a line
for each entry point that you use, and one for what the packages share:

```html
<script type="importmap">
  {
    "imports": {
      "@candlespan/core": "/node_modules/@candlespan/core/dist/index.js",
      "@candlespan/core/internal/": "/node_modules/@candlespan/core/dist/internal/",
      "@candlespan/core/theme": "/node_modules/@candlespan/core/dist/theme.js",
      "@candlespan/indicators": "/node_modules/@candlespan/indicators/dist/indicators.js"
    }
  }
</script>
```

Nothing is dropped then: the browser loads the whole file of each entry point, all indicators
for example, and what it shares with the others.

A CDN that serves the files of a package as they are works too: write its address and the
version in place of `/node_modules/`, the same version in every line.

## A shadow root

It can be open or closed. `createChart` takes an `HTMLElement`, so put a `div` with
a height into the shadow root and pass that.

## A frame

The frame needs only `sandbox="allow-scripts"`. Its origin is `null` then, so your
server has to allow that, and `localStorage` throws. The wheel over the chart
zooms it, and with [`input: { wheel: false }`](options.md#look-and-input) it scrolls
the page around the frame. While a splitter next to the frame is dragged, set
`pointer-events: none` on the frame, or it takes the pointer.

## A Content Security Policy

The library creates no `<style>` and no `<script>`, writes no HTML, and needs no
policy for Trusted Types. It works with this Content Security Policy (CSP):

```html
<meta
  http-equiv="Content-Security-Policy"
  content="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' https://prices.example.com wss://prices.example.com; require-trusted-types-for 'script'; trusted-types 'none'"
/>
```

`connect-src` is for your datafeed: `https:` for its history, and `wss:` for a WebSocket with live
bars, which `https:` does not cover. `worker-src` and `font-src` are not needed. Two parts need one more:

- `img-src` for [your logo](picture.md#your-logo) in a picture, with its address, or `data:` if it is one.
- `frame-src 'self'` for the [sandbox](sandbox.md) of scripts, and for the large editor.

With such a policy the browser ignores a `style` attribute in your HTML, so the height of
the chart belongs into a CSS file. Test it with a build: the development server of
Vite needs inline styles.

## A native app

In an app the chart runs in a WebView. Load the page from an `https` address:
from `file://` browsers load no JavaScript modules. If the app has the connection to
your server, the datafeed can ask it through messages:

```ts
import type { Bar, Datafeed, LiveHandlers, SymbolInfo } from '@candlespan/core';

/** What the app sends. An answer has the `id` of its question. */
type FromApp =
  | { type: 'answer'; id: number; result?: unknown; error?: string }
  | { type: 'bar'; id: number; bar: Bar }
  | { type: 'connection'; isUp: boolean };

/** `send` posts a message to the app. Call `receive` with each one that comes from there. */
export function appDatafeed(send: (message: object) => void) {
  const waiting = new Map<number, (answer: { result?: unknown; error?: string }) => void>();
  const live = new Map<number, LiveHandlers>();
  let isUp = false; // until the app says so
  let lastId = Date.now(); // no id of an earlier page: the app may still send to those

  const ask = (type: string, about: object, signal: AbortSignal) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++lastId;
      waiting.set(id, ({ result, error }) => (error ? reject(new Error(error)) : resolve(result)));
      signal.addEventListener('abort', () => waiting.delete(id)); // the chart waits no more
      send({ type, id, ...about });
    });

  const datafeed: Datafeed = {
    resolveSymbol: async (symbol, signal) => (await ask('resolveSymbol', { symbol }, signal)) as SymbolInfo,
    getBars: async ({ symbol, ...request }, signal) =>
      (await ask('getBars', { symbol: symbol.id, ...request }, signal)) as Bar[],
    subscribeBars({ symbol, interval }, handlers) {
      const id = ++lastId;
      live.set(id, handlers);
      send({ type: 'subscribe', id, symbol: symbol.id, interval });
      if (!isUp) handlers.onDisconnect();
      return () => {
        live.delete(id);
        send({ type: 'unsubscribe', id });
      };
    },
  };

  const receive = (message: FromApp) => {
    if (message.type === 'bar') live.get(message.id)?.onBar(message.bar);
    else if (message.type === 'answer') {
      waiting.get(message.id)?.(message);
      waiting.delete(message.id);
    } else if (message.isUp !== isUp) {
      isUp = message.isUp;
      for (const { onDisconnect, onReconnect } of [...live.values()]) isUp ? onReconnect() : onDisconnect();
    }
  };
  return { datafeed, receive };
}
```

Send `isUp: true` once your live connection is open: until then the chart says "Not live".
Send `false` when the connection is lost or the app goes to the background, and `true` when
the app is back in front with its connection. Then the chart loads what it has missed. Also
send it when the page has loaded again, because the page has forgotten it.

End all subscriptions in the app when the page loads: the page before cannot do it any more. An `id` needs 64 bits in the app.

## Tests of your page

What helps when Playwright or another tool drives a page with a chart:

- **Wait for the prices, not for the canvas.** The chart is a `group` whose name has its symbol, its interval and the last price: `page.getByRole('group', { name: /^ACME, 1m, \d/ })`.
- **Compare the bars, not the picture.** With the module [`view`](view.md) in the list, `chart.modules.view.bars.now` has the loaded ones.
- **A press right after a list or a form has opened does nothing.** For half a second a press counts as the second half of a double click, so that nobody picks what they have not seen yet. Wait 500 ms, or press again until something happens.
- **The buttons of a row in the legend show while the mouse is over that row**, and always on a touch screen. Move the mouse there first. In the main pane they are in the list behind the button at the end of the line.
