# Interval menu

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';

export function show(container: HTMLElement, datafeed: Datafeed) {
  return createChart(container, { symbol: 'DEMO', interval: '1h', datafeed, modules: [intervalMenu()] });
}
```

A button with the interval of the chart. It opens a list of all intervals that the
symbol has, and a press changes the chart. Beside it stand the favorites as short
buttons. A star in the list makes an interval a favorite.

| Option      | Default                             |                                                                                                                                                                                                 |
| ----------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `available` | all that the symbol has             | What is offered of them, as in `['1m', '1h', '1D']`.                                                                                                                                            |
| `denied`    | none                                | Intervals that this customer does not have, each with the reason: `{ '1s': 'Not for your account' }`. See [below](#lock-some-for-a-customer).                                                   |
| `onDenied`  | none                                | Called with the interval when a trader presses a denied one.                                                                                                                                    |
| `favorites` | `1m`, `5m`, `15m`, `1h`, `4h`, `1D` | The favorites until the trader sets a star.                                                                                                                                                     |
| `place`     | `'end'`                             | `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                                                                                                               |
| `controls`  | `true`                              | `false`: no buttons, and the stars stay in `now`. Your page chooses with `chart.update({ interval })`, or [opens our list](using-modules.md#open-our-lists-from-your-own-button) with `open()`. |

A wrong value throws.

- The list and the favorites are in the order of their length, whatever order you give.
- A favorite that the symbol does not have stays at its place, pale. So no button moves when the symbol changes.
- Where the row is narrower than 480 pixels, as on a phone, the favorites stand first in the list and not beside the button. The row is the element around it that has a `position`, so give an element of yours the whole width and not only that of the buttons.
- While the list is open nothing moves. The favorites follow when it closes.
- Up and down go through the list, Enter picks, and right goes to the star.
- To write `M1` for `1m`, [translate](theme-and-language.md) it: `texts: { '1m': 'M1' }`. The legend and the name for screen readers follow from version 0.1.3 on.

The favorites belong to the person: they are the same in all charts and layouts of a
trader. The page [saves them](saving.md) with everything else that a trader sets. The
interval itself is no setting. It is in [`chart.state`](options.md#state).

## Lock some for a customer

If only some accounts have seconds, name them in `denied`, with the reason that a trader
reads:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';

const reason = 'Not for your account';

export function show(container: HTMLElement, datafeed: Datafeed, hasSeconds: boolean) {
  const intervals = intervalMenu({
    denied: hasSeconds ? {} : { '1s': reason, '5s': reason },
    onDenied: (interval) => location.assign(`/help?about=${interval}`),
  });
  return createChart(container, { symbol: 'DEMO', interval: '1h', datafeed, modules: [intervals] });
}
```

The list shows them with a lock and the reason, as long as the `intervals` of the symbol
have them. A favorite is pale at its place, and the mouse and a screen reader tell the reason.
No press changes the chart. `onDenied` hears of it, for example to open a page that explains
it. Without `onDenied` they cannot be pressed. After `update({ denied: {} })` all are free. A
[language](theme-and-language.md) translates the reason if its `texts` have it.

`denied` is only for what a trader presses here. Your page decides about the rest:

- `chart.update({ interval })` and the `interval` of `createChart` show a denied one, and the list marks it as chosen, with its lock. So look at an interval that you have [saved](saving.md) before you give it back.
- A chart in a [layout](layouts.md) comes back with the interval that it had, and [linked charts](linked-charts.md) with `interval: true` follow each other to one that is denied in only some of them. Give all charts of a trader the same `denied`.

It runs in the browser, so it is a sign and no protection. Refuse those bars on your server
too.

## Change it from your code

`chart.modules.intervalMenu` has:

|                                     |                                                                                                                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `now.favorites`                     | What counts, as in `[{ key: '1h' }, { key: '1D' }]`.                                                                                                                 |
| `from.favorites`                    | `'page'`, or `'person'` once the trader has set a star. Then the list ends with "Default".                                                                           |
| `watch(listener)`                   | Calls it now and after every change, whoever made it. Returns the end of it.                                                                                         |
| `set({ favorites })`                | For the trader, as a star does. `undefined` is "Default".                                                                                                            |
| `isOpen`, `open(button)`, `close()` | The list, [from a button of yours](using-modules.md#open-our-lists-from-your-own-button).                                                                            |
| `update(options)`                   | Any of the options above. What you leave out stays as it is, and `undefined` puts an option back to its default. The `favorites` count until the trader sets a star. |

For a control of your own you need no module: `chart.state.info` has the `intervals` of
the symbol, and `chart.update({ interval })` changes the chart.
