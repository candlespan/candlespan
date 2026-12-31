# A picture of the chart

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { picture } from '@candlespan/toolbar/picture';

export function show(container: HTMLElement, datafeed: Datafeed) {
  return createChart(container, { symbol: 'DEMO', interval: '1D', datafeed, modules: [picture()] });
}
```

A button with "Copy picture" and "Save picture". With [`contextMenu`](context-menu.md) the
same two are in the menu of a right click.

It is a PNG of what the trader sees at that moment: the panes, the axes, the legend and
the drawings, as large as the chart and as sharp as the screen. Buttons,
lists and forms are not in it.

| Option     | Default |                                                                                                                                                                                                                           |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `controls` | `true`  | `false`: no button.                                                                                                                                                                                                       |
| `place`    | `'end'` | Where it stands: `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                                                                                                                        |
| `caption`  | `false` | `true`: a line below the chart with the symbol, the interval and the time of the picture. The picture is 36 pixels higher then. `{ text, logo }`: also your name or address and your logo, at the right end of that line. |

A wrong value throws.

## From your page

| `chart.modules.picture` |                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------- |
| `take()`                | The PNG as a `Blob`, for example to send it to your server.                                  |
| `copy()`                | Puts it into the clipboard.                                                                  |
| `save()`                | Saves it as a file such as `ACME-1D-2026-12-27-1403.png`.                                    |
| `update(options)`       | Any of the options above. What you leave out stays as it is, and `undefined` is the default. |

```ts
import type { Chart } from '@candlespan/core';
import type { picture } from '@candlespan/toolbar/picture';

export async function share(chart: Chart<ReturnType<typeof picture>>) {
  const body = await chart.modules.picture?.take();
  if (body) await fetch('/api/pictures', { method: 'POST', body });
}
```

- What your page has changed right before, such as the theme, is in the picture. What still loads is not: wait until `chart.state.status` is `'ready'`.
- A browser lets a page copy only right after a press, only with https, and in some WebViews not at all. Then "Copy picture" is not in the list, or a text on the chart says that it did not work, and `copy()` rejects.
- A chart without a size has no picture, so `take()` rejects.
- An `<img>` that your page has put into the label of a line is not in it.

## Your logo

`logo` is an address, also a `data:` one. The logo is 20 pixels high. An SVG needs a `width` and a
`height`.

If it is on another site, such as a CDN, its server has to send
`Access-Control-Allow-Origin`. Without that a browser lets nobody read a picture that has the logo
in it. `take()`, `copy()` and `save()` reject then and say so. A trader who presses our
button still gets the picture, without the logo, and `onError` hears why.
The same happens when a [Content Security Policy](embedding.md#a-content-security-policy) of your page does not allow the address in `img-src`.
