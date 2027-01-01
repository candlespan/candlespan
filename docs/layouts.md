# Layouts

A trader keeps several setups of the charts of your page, gives them names and opens them
from a button. Nobody has to press "Save": every change is stored at once.

```ts
import { createChart, type Datafeed, type LastView } from '@candlespan/core';
import { indicators, rsi, sma } from '@candlespan/indicators';
import { layouts, layoutStore } from '@candlespan/layouts';
import { linked } from '@candlespan/layouts/linked';
import { localLayouts } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';

export function show(boxes: HTMLElement[], datafeed: Datafeed, user: { id: string }) {
  const store = layoutStore({ here: localLayouts(user.id) }); // one for all charts of the page
  const link = linked();
  const start: LastView = { symbol: 'ACME', interval: '1h' };
  return boxes.map((box, i) => {
    const name = `chart-${i}`; // the same on every visit
    return createChart(box, {
      ...(store.last(name) ?? start),
      datafeed,
      modules: [volume(), indicators({ available: [sma, rsi] }), layouts({ store, chart: name }), link],
    });
  });
}
```

`layouts` takes the place of `saved` and `onSave`: leave both out. It works with one chart too.

Give the module itself, as above, and not a function that [loads it later](modules.md#load-it-later): the layout is opened
when the module is there, and takes back what the trader has changed on the chart until then.

## What a layout has

- All [settings of the modules](modules.md#settings-of-a-trader) of each chart: indicators, chart type, scale, volume, links.
- The interval of each chart, as this browser has left it. Looking around in another interval or symbol changes nothing for other tabs.
- **The symbol stays** when another layout is opened. A trader can tick "Always open with ACME" for a layout. Of [linked charts](linked-charts.md) one that does not share its symbol comes back with its own.
- What belongs to the person, such as the colors of the candles and the drawings, is the same in all layouts, and in all charts of the page at once. [See which drawings follow a symbol](https://candlespan.com/examples/drawings/).
- The theme and the language are never in it.

The first change makes the first layout, "My layout". Until then a chart has what
[`localSaved`](saving.md) has kept under the same name, so nothing is lost when you change over.

## Nothing gets lost

- A layout that was deleted comes back with "Undo", in the menu or in the legend, until the next change.
- "Earlier versions" has the state from before each break of 4 hours, the last seven. Going back can be undone too.
- What two tabs change in one layout is put together, and each one shows it as soon as nothing is dragged and no field or list is in use. The symbol and the interval of a chart never change by that.
- If the browser stores nothing, the menu says "Only on this page".
- A tab that is still on an older version of your page never writes over what a newer one has stored. When a trader changes something in it, the menu says "Not saved. Needs a newer version of this page".

It is stored in this browser, and nobody has it on another device. The browser can delete it
when its data is cleared, and Safari does that also after 7 days without a click on your page.
`removeLocalData(user.id)` of `@candlespan/core/storage` deletes all of it.

## On your server

With a `storage` a trader has the layouts on every device. `load` and `save` are enough:

```ts
import { layoutStore, type EarlierLayout, type LayoutAnswer, type LayoutRow } from '@candlespan/layouts';
import { localLayouts } from '@candlespan/core/storage';

declare const user: { id: string };

async function ask<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`/users/${user.id}/layouts${path}`, init);
  if (!response.ok) throw new Error(`${response.status}`);
  return (await response.json()) as T;
}

const store = layoutStore({
  here: localLayouts(user.id),
  storage: {
    load: ({ signal }) => ask<LayoutRow[]>('', { signal }),
    save: (changes, { signal, leaving }) =>
      ask<LayoutAnswer[]>('', { method: 'PATCH', body: JSON.stringify(changes), signal, keepalive: leaving }),
    earlier: (id, { signal }) => ask<EarlierLayout[]>(`/${id}/earlier`, { signal }),
  },
});
export const ready = store.ready(); // wait for it before `createChart`, so a new device begins with the layout that was used last
```

- Everything stays in this browser too. The chart starts with that and needs no connection.
  A change goes to the server a second later, and what a closed page could not send goes there with the next visit.
- What a trader had in this browser before you had a server goes there by itself.
- What two devices change is put together value by value. Of two changes of one value the one that arrives last counts.
- The page asks again when it is seen again. With `watch` it also hears of a change at once, for example from your socket.
- Without a connection the button has a sign, and the menu says "Not saved. Trying again".
  An answer `{ id, refused: { text } }` shows your reason. This layout is sent again when it changes,
  and after the page has asked your server again: when it is seen again, or when `watch` has told of something new.
- Before a trader signs out, `await store.flush()`: it gives how many layouts could not be sent. What belongs to the person, such as the colors, counts as one of them. They wait in this browser, so do not call `removeLocalData` then.
- What your storage throws goes to `onError` of `layoutStore`, once until it works again, as a [`ChartError`](options.md#errors). Default: `console.error`.

Your server has two duties. **It checks who has signed in**, and never goes by the id in the address.
And it stores a change only if `basedOn` is the `rev` that is there, in one transaction: `applyLayouts`
does that, also keeps the earlier versions, and gives the answers. It runs in Node:

```ts
import { applyLayouts, type LayoutChange, type LayoutRow } from '@candlespan/layouts';

export function save(rows: Map<string, LayoutRow>, changes: readonly LayoutChange[]) {
  const answers = applyLayouts({ rows }, changes); // changes `rows`: write them back in the same transaction
  return answers;
}
```

`examples/layout-server.ts` in our repository is a whole server for the lines above, with a database.
A removed layout stays as a row with the value `null` for 30 days, so that all devices hear of it.
A device that was off for longer brings the layout back.

## From your code

| Of the store                                           |                                                                                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `last(chart)`                                          | Symbol, interval and zoom for `createChart`. Null: this chart was never there. Your page decides whether it follows.                 |
| `state`                                                | `layouts`, the id of the `open` one, `savedAt`, `onlyOnThisPage` and `canUndo`. For a server also `saving`, `loading` and `problem`. |
| `watch(listener)`                                      | Calls it now and after every change. Returns the end of it.                                                                          |
| `open(id)`, `rename(id, name)`, `remove(id)`, `undo()` | As in the menu.                                                                                                                      |
| `create(name)`                                         | A copy of the open one. `create(name, 'page')`: an empty one, as your page has set up the charts. Returns its id.                    |
| `setAlways(id, symbol)`                                | The symbol that it opens with. Null: the symbol stays.                                                                               |
| `earlier(id)`, `goBack(id, at)`                        | The earlier versions, the newest first.                                                                                              |
| `setPage(value)`, `page`                               | Something of your own in the open layout, for example how many charts there are.                                                     |
| `ready()`, `flush()`                                   | With a server: the first answer is there, and send what is left.                                                                     |
| `destroy()`                                            | When the trader signs out. Destroy the charts first.                                                                                 |

With `layouts({ store, chart, controls: false })` there is no button, and your page has a list of its own. `chart.modules.layouts.update({ controls, place })` changes that button while the chart runs. Our list opens [from a button of yours](using-modules.md#open-our-lists-from-your-own-button) too, with `chart.modules.layouts.open(button)`.

```ts
import type { LayoutStore } from '@candlespan/layouts';

export function showLayouts(list: HTMLSelectElement, store: LayoutStore) {
  const show = () => {
    const { layouts, open } = store.state;
    list.replaceChildren(...layouts.map(({ id, name }) => new Option(name ?? 'My layout', id, false, id === open)));
  };
  list.onchange = () => store.open(list.value);
  return store.watch(show);
}
```
