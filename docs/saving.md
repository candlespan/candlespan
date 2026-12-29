# Save what a trader sets

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { indicators, rsi, sma } from '@candlespan/indicators'
import { localSaved } from '@candlespan/core/storage'
import { volume } from '@candlespan/indicators/volume'

export function show(container: HTMLElement, datafeed: Datafeed, user: { id: string }) {
  const mine = localSaved(user.id, 'main')
  const at = mine.last ?? { symbol: 'DEMO', interval: '1m' }
  return createChart(container, {
    ...at,
    datafeed,
    modules: [volume(), indicators({ available: [sma, rsi] })],
    saved: mine.saved,
    onSave: mine.save,
    onChange: mine.moved,
  })
}
```

After a reload the trader has the same indicators, columns, symbol, interval and
zoom, in this browser. `localSaved` takes your id of the trader and a name for the
chart. **Neither may ever change,** because what is stored is found by them.

- `saved` and `save` are for what is set in the chart: all [settings of its modules](modules.md#settings-of-a-trader).
- `last` and `moved` are for the place: symbol, interval and zoom. `last` is `null` for somebody who was never here.
- The theme, the language and what is typed in a form are never saved.
- The options that you give your modules, such as `initial`, count until the trader changes something. They are not stored, so a new default reaches everybody who has kept the old one.

## Your page decides the symbol

`last` is an offer. A page that is about one symbol passes that one, and the rest is
as the trader left it:

```ts
import type { LastView } from '@candlespan/core'
import type { SavedHere } from '@candlespan/core/storage'

export function startAt(mine: SavedHere, linked: string | null): LastView {
  const last = mine.last ?? { symbol: 'DEMO', interval: '1h' }
  return linked ? { ...last, symbol: linked } : last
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

`saved` and `onSave` are plain options of the chart. With a storage that answers at
once, such as a file of a desktop app, `together` does what `localSaved` does:

```ts
import { createChart, type Datafeed } from '@candlespan/core'
import { together, type SavedChart } from '@candlespan/core/storage'
import { volume } from '@candlespan/indicators/volume'

interface Store {
  read(): SavedChart
  write(text: SavedChart): void
}

export function show(container: HTMLElement, datafeed: Datafeed, store: Store) {
  return createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [volume()],
    saved: store.read(),
    onSave: (now, before) => store.write(together(before, now, store.read())),
  })
}
```

`now` is all that the trader has set, and `before` is the state that it was made from. With
both, `together` finds what has changed, and leaves everything else as it is in the
store by now.

**`onSave` has to answer at once.** The chart treats a change as stored as soon as
`onSave` returns without throwing. An `async` function always does that, and when its
promise rejects, `onError` is not called. So for a server:

- Keep the newest text in the page, and send it when it has not changed for a second.
- Send one request after the other. A slow one could otherwise arrive last, with an old text.
- Let the server refuse a text that was made from an old one. Then read the new one, and put both together with `together`.
- Tell the trader yourself when it fails, and try again.
- Read before you make the chart. A chart that starts without what is stored shows the defaults, but `before` is empty then, so its first change does not delete anything either.

## When it is not saved

If `onSave` throws, `onError` gets an error with the code `save-failed`, for example
because the storage is full or the browser blocks it. The chart goes on with what
the trader has set, and the next change that can be stored brings everything with
it. So do `destroy`, which tries once more, and a new chart that gets the `saved` of
the old one.

Tell the trader, or nobody knows why it is all gone the next day:

```ts
import type { ChartError } from '@candlespan/core'

export function tellTrader(error: ChartError, banner: HTMLElement): void {
  if (error.code === 'save-failed') banner.textContent = 'Your chart settings could not be saved in this browser.'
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
import type { Chart } from '@candlespan/core'
import { removeLocalData } from '@candlespan/core/storage'

export async function logOut(chart: Chart, userId: string): Promise<void> {
  chart.destroy()
  await removeLocalData(userId)
}
```

It does not reach the other tabs that are open: each still knows its last symbol and
interval until it is closed.

## Your own module

Put what a trader can change into a [table of settings](modules.md#settings-of-a-trader),
and it is saved with everything else. The names in it are stored for years, so a new
meaning needs a new name.
