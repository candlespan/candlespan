# Save what a trader sets

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { indicators, rsi, sma } from '@candlespan/indicators';
import { localSaved } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';

export function show(container: HTMLElement, datafeed: Datafeed, user: { id: string }) {
  const mine = localSaved(user.id, 'main');
  const at = mine.last ?? { symbol: 'DEMO', interval: '1m' };
  return createChart(container, {
    ...at,
    datafeed,
    modules: [volume(), indicators({ available: [sma, rsi] })],
    saved: mine.saved,
    onSave: mine.save,
    onChange: mine.moved,
  });
}
```

After a reload the trader has the same indicators, columns, symbol, interval and
zoom, in this browser. `localSaved` takes your id of the trader and a name for the
chart. **Neither may ever change,** because what is stored is found by them.
A page without accounts passes a fixed text as the id, such as `'guest'`. Then everybody who uses this browser shares the settings.

- `saved` and `save` are for what is set in the chart: all [settings of its modules](modules.md#settings-of-a-trader).
- `last` and `moved` are for the place: symbol, interval and zoom. `last` is `null` for somebody who was never here.
- The theme, the language and what is typed in a form are never saved.
- The options that you give your modules, such as `initial`, count until the trader changes something. They are not stored, so a new default reaches everybody who has kept the old one.

## Your page decides the symbol

`last` is an offer. A page that is about one symbol passes that one, and the rest is
as the trader left it:

```ts
import type { LastView } from '@candlespan/core';
import type { SavedHere } from '@candlespan/core/storage';

export function startAt(mine: SavedHere, linked: string | null): LastView {
  const last = mine.last ?? { symbol: 'DEMO', interval: '1h' };
  return linked ? { ...last, symbol: linked } : last;
}
```

If something beside the chart shows a symbol too, such as an order ticket, take it
from the same object, and later from [`onChange`](options.md#state). An order for
another symbol than the one in the chart costs money.

## Several charts and tabs

Give each chart of a page a name of its own, for example its place, `'c0'` to `'c3'`.
Each keeps its indicators, its type and its place. What belongs to the person, such
as the grid, is the same in all charts of a trader.

Two tabs can show the same chart. What each of them changes is put together: an
indicator that is added here and one that is removed there both count. If both
change the same value, the last one counts. All numbers of one indicator are one value,
and the color and the width of a drawing are two. After a reload a tab is where it was,
and a new tab begins where the trader was last.

- Two tabs that store in the very same instant can lose one of the two changes.
- Another chart of the page sees a change that belongs to the person at its next start.
- A zoom is saved 300 ms after its last change. If the page closes earlier, the zoom from before is restored.

## A place of your own

For a server of your own, decide first what it has to keep:

- **The settings of one chart.** Read them before you make the chart, and give it an `onSave` that answers at once and puts the writes in a queue: [On your server](#on-your-server).
- **The same layouts on every device.** Use [layouts](layouts.md#on-your-server), not `saved` and `onSave`. They have such a queue. [An example with two devices](https://candlespan.com/examples/layouts-on-a-server/) shows it.

`saved` and `onSave` are plain options of the chart. With a storage that answers at
once, such as a file of a desktop app, `together` does what `localSaved` does:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { together, type SavedChart } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';

interface Store {
  read(): SavedChart;
  write(text: SavedChart): void;
}

export function show(container: HTMLElement, datafeed: Datafeed, store: Store) {
  return createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [volume()],
    saved: store.read(),
    onSave: (now, before) => store.write(together(before, now, store.read())),
  });
}
```

`now` is all that the trader has set, and `before` is the state that it was made from. With
both, `together` finds what has changed, and leaves everything else as it is in the
store by now.

**`onSave` has to answer at once.** The chart treats a change as stored as soon as
`onSave` returns without throwing. An `async` function always does that, and when its
promise rejects, `onError` is not called. So a server needs a queue in the page.

## On your server

This one sends the newest text a second after a change, and one request after the other: a slow one
could otherwise arrive last, with an old text. When one fails, it tells you and tries again.

```ts
import { together, type SavedChart } from '@candlespan/core/storage';

/** What your server has. Each write gives it another `rev`. */
interface Stored {
  rev: number;
  saved: SavedChart;
}

/** Reads what is stored, and sends each change. `tell` gets every failure, and null when everything is stored. */
export async function serverSaved(url: string, tell: (error: unknown) => void) {
  async function ask(init?: RequestInit) {
    const response = await fetch(url, { cache: 'no-store', ...init });
    const isRefused = response.status === 409;
    if (!response.ok && !isRefused) throw new Error(`${response.status}`);
    return { isRefused, answer: (await response.json()) as Stored };
  }

  let stored = (await ask()).answer;
  let newest = stored.saved;
  let sending: SavedChart | undefined; // the same text until there is an answer: nobody knows whether a lost one has arrived
  let isBusy = false;
  let hurry = () => {};

  async function send() {
    if (isBusy) return;
    isBusy = true;
    let failures = 0;
    while (newest !== stored.saved) {
      await new Promise<void>((go) => {
        hurry = go;
        setTimeout(go, Math.min(1000 * 2 ** failures, 30_000));
      });
      const text = (sending ??= newest);
      const body = JSON.stringify({ basedOn: stored.rev, saved: text });
      try {
        const { isRefused, answer } = await ask({
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body,
          keepalive: body.length < 20_000, // it goes on when the page closes. Browsers refuse that above 64 KB
        });
        // Another tab was first: its changes, then those that were sent, then those since then.
        if (isRefused) newest = together(text, newest, together(stored.saved, text, answer.saved));
        stored = isRefused ? answer : { rev: answer.rev, saved: text };
        sending = undefined;
        failures = 0;
      } catch (error) {
        failures++;
        tell(error);
      }
    }
    isBusy = false;
    tell(null);
  }

  document.addEventListener('visibilitychange', () => hurry()); // also when the page closes
  addEventListener('beforeunload', (event) => {
    if (newest !== stored.saved) event.preventDefault(); // the browser asks whether to leave
  });

  return {
    get saved() {
      return newest;
    },
    save(now: SavedChart, before: SavedChart) {
      newest = together(before, now, newest);
      void send();
    },
  };
}
```

Wait for `serverSaved` before `createChart`, and pass `saved: mine.saved` and `onSave: mine.save`. It rejects when the
first read fails. A chart that starts without what is stored shows the defaults, but `before` is empty then, so
its first change does not delete anything either.

- Call it once for each trader and chart, outside of a component: it goes on sending when the chart is gone.
- Show the trader what `tell` gets. `onError` hears nothing of it.
- **Your server checks who has signed in.** It answers `GET` with `{ rev, saved }`, for somebody new `{ rev: 0, saved: {} }`.
- It stores a `PUT` only if `basedOn` is the `rev` that is there, in one transaction, and answers with the new `{ rev, saved }`. Otherwise it answers 409 with what it has, and the page puts both together.
- What could not be sent before the page is gone is lost. A computer asks the trader first, a phone often does not. [Layouts](layouts.md#on-your-server) keep it in the browser and send it with the next visit.

## When it is not saved

If `onSave` throws, `onError` gets an error with the code `save-failed`, for example
because the storage is full or the browser blocks it. The chart goes on with what
the trader has set, and the next change that can be stored brings everything with
it. So do `destroy`, which tries once more, and a new chart that gets the `saved` of
the old one.

Tell the trader, or nobody knows why it is all gone the next day:

```ts
import type { ChartError } from '@candlespan/core';

export function tellTrader(error: ChartError, banner: HTMLElement): void {
  if (error.code === 'save-failed') banner.textContent = 'Your chart settings could not be saved in this browser.';
}
```

A text that cannot be read does not stop the chart: `onError` gets `invalid-data`, and
your defaults count. A text of a newer version of your page is not overwritten.

## Another trader

Make a new chart for each trader, with `localSaved` for their id. In React a `key`
does that, see [Save what a trader sets](react.md#save-what-a-trader-sets). A chart
that stays would go on with the settings of the one before.

On a computer that others use too, delete everything at logout, after the charts are
destroyed:

```ts
import type { Chart } from '@candlespan/core';
import { removeLocalData } from '@candlespan/core/storage';

export async function logOut(chart: Chart, userId: string): Promise<void> {
  chart.destroy();
  await removeLocalData(userId);
}
```

It does not reach the other tabs that are open: each still knows its last symbol and
interval until it is closed.

## Your own module

Put what a trader can change into a [table of settings](modules.md#settings-of-a-trader),
and it is saved with everything else. The names in it are stored for years, so a new
meaning needs a new name.
