# Price alerts

A line with a bell at each price that a trader waits for. `@candlespan/alerts` needs nothing but
the core. Your server keeps the alerts of the account and watches the prices, also while no page is open. Without a server [this browser keeps them](#without-a-server).

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { alerts, type AlertList, type AlertSource } from '@candlespan/alerts';

const source: AlertSource = {
  async getAlerts(signal): Promise<AlertList> {
    const answer = await fetch('/my/alerts', { signal, cache: 'no-store' });
    if (!answer.ok) throw new Error(`No alerts: HTTP ${answer.status}`);
    return { alerts: await answer.json() };
  },
  async save(change, signal) {
    const answer = await fetch('/my/alerts', {
      signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(change),
    });
    if (!answer.ok) throw new Error(`Not saved: HTTP ${answer.status}`);
  },
};

export function show(container: HTMLElement, datafeed: Datafeed) {
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [alerts({ source })] });
}
```

`getAlerts` gives all alerts of the account, over all symbols. One is
`{ id, symbolId, rule: { kind: 'price', price: 103, when: 'reaches' } }`, and `symbolId` is the `id` that your
datafeed gives. `when` is `'reaches'` for both directions, `'up'` or `'down'`.

`save` writes one change: `{ kind: 'create', requestId, id, value }`, `'change'` with `basedOn` too, or `'remove'` without a `value`.
[Below](#what-you-give-and-what-your-traders-get) is what your server does with `basedOn` and `requestId`. When it resolves, the list is read again and shows it. It can also resolve with
the new list, which spares that request, or with `{ refused: { text: 'You can have 50 alerts' } }`, and the trader reads
your sentence. When it rejects, or does not answer within 30 seconds, nobody knows whether it was saved. The
next list shows it, and the chart never sends the change again by itself. A list that does not show yet what `save` has saved is read again
for 30 seconds, so a copy of your database may be a moment behind. Without `save` the alerts can only be looked at.

Without `watch` the list is read again every 15 seconds. With it your server tells the chart at once:

```ts
import type { AlertSource } from '@candlespan/alerts';

export const watch: AlertSource['watch'] = (changed, lost) => {
  const socket = new WebSocket('wss://example.com/my/alerts');
  socket.addEventListener('message', changed);
  socket.addEventListener('close', lost);
  return () => socket.close();
};
```

From then on the chart relies on it, so call `lost` whenever the connection ends. The chart then reads the list every
15 seconds and calls `watch` again each time, so nothing in here has to connect again. If your socket connects again by itself, call
`changed` when it has: something can have fired meanwhile. After a sleep of the device the chart reads the list by itself.

If your server takes longer than 30 seconds, it can still save a change after the chart has stopped waiting. For a new alert the trader then reads “No
answer. The alert can still appear in the list, so do not add it again yet”. If your server is that slow, let it answer
early, or refuse what it has not started yet.

## What your traders can do

The button **Alerts** opens the list of the account over all symbols, with those that have fired. **New alert** opens the
form at the last price, and a price between two steps is not saved. On the chart a drag of the bell moves an alert, and
a press on it opens the form. With the module [`contextMenu`](context-menu.md) a right click, or a long press with a finger,
adds one at that price, and on a bell it pauses or deletes. `plus: true` adds a plus where the crosshair meets the prices.

When an alert fires, a card on the chart says so until it is closed. It has the three newest ones, and the others are in the list. A sound and notifications of the browser are switches in the
list. Both are off until the trader turns them on, and only for this visit. Emails and messages to a phone
are sent by your server, and `channels` lets a trader choose between them:

```ts
import { alerts, type AlertSource } from '@candlespan/alerts';

declare const source: AlertSource;

export const mine = alerts({
  source,
  channels: { push: 'Push', mail: 'Email' },
  available: ['up', 'down'],
  onFire: ({ symbolId, fired }) => console.log(`${symbolId} at ${fired.price}`),
});
```

| Option      | Default                     |                                                                                                                                                               |
| ----------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`    | `null`                      | your alerts. `null` when somebody signs out: everything of the account leaves at once                                                                         |
| `controls`  | `true`                      | the button “Alerts”. Without it your page calls `open`                                                                                                        |
| `plus`      | `false`                     | the plus at the crosshair                                                                                                                                     |
| `available` | `['reaches', 'up', 'down']` | what a trader can choose, the first one for a new alert. With `[]` nobody can add one                                                                         |
| `channels`  | none                        | names that `save` gets in `channels`, and what a trader reads for each                                                                                        |
| `form`      | ours                        | fills the form with [an element of yours](#a-form-of-yours)                                                                                                   |
| `onFire`    | none                        | hears of each alert that fires while the chart shows the list, once for each chart. Two charts with one server both call it, with `localAlerts` only one does |
| `color`     | a violet                    | of the lines                                                                                                                                                  |

`chart.modules.alerts` does the same from your page. `now` has the list, and `watch` tells of each change. `open`, `close`,
`create({ symbolId, price })` and `edit(item)` show the list and the form. `add`, `change` and `remove` write without them. Each
resolves when it is saved, and rejects with a reason that a trader can read, or with a `TypeError` for a mistake of the page. `update`
changes any option.

### A form of yours

```ts
import { alerts, type AlertSource } from '@candlespan/alerts';

declare const source: AlertSource;

export const mine = alerts({
  source,
  form({ element, item, symbolId, tickSize, fields, save, close, signal }) {
    const price = Object.assign(document.createElement('input'), {
      type: 'number',
      step: tickSize,
      value: fields.rule.price,
    });
    const button = Object.assign(document.createElement('button'), {
      textContent: item ? 'Save' : `New alert for ${symbolId}`,
    });
    const problem = document.createElement('p');
    button.addEventListener('click', async () => {
      try {
        await save({ ...fields, rule: { ...fields.rule, price: price.valueAsNumber } });
        close();
      } catch (cause) {
        if (!signal.aborted) problem.textContent = (cause as Error).message;
      }
    });
    element.append(price, button, problem);
  },
});
```

`item` is `null` for a new alert, and `fields` is what the form begins with. `signal` aborts when the form goes: at a sign out, when
another device has changed the alert, or when the trader closes it. After that `save` writes nothing and rejects, so a form that waits for
something of its own has to look at it.

## What you give, and what your traders get

Only `getAlerts` is needed. Everything else can be added later.

| You give                      | Your traders get                                                                              | Without it                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `getAlerts`                   | their alerts as lines, read again every 15 seconds                                            | nothing is shown                                          |
| `save`                        | adding, moving, pausing and removing on the chart                                             | the alerts can only be looked at                          |
| `save` resolves with the list | the change stands at once                                                                     | one more request, and “Saving” until it is answered       |
| `watch`                       | an alert that has fired leaves the chart the moment your server tells of it                   | it leaves within 15 seconds                               |
| `rev` of an alert             | a change made on the phone is never written over: refuse one whose `basedOn` is another `rev` | the last one to write wins                                |
| `rev` of the list             | an answer that overtook another one is recognised and dropped                                 | the question asked last counts                            |
| memory of `requestId`         | a request that a proxy has repeated is done once                                              | it can make an alert twice. The chart sends each one once |

## Without a server

`localAlerts` keeps the alerts in this browser, and the chart watches the prices itself:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { localAlerts } from '@candlespan/core/storage';
import { alerts } from '@candlespan/alerts';

export function show(container: HTMLElement, datafeed: Datafeed, user: string) {
  const source = localAlerts({ user, feed: 'demo' });
  const onFire = ({ rule, fired }: { rule: { price: number }; fired: { price: number } }) =>
    console.log(`${rule.price} reached at ${fired.price}`);
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [alerts({ source, onFire })] });
}
```

`user` is your id of the trader, and `feed` a name for your prices, another one for another market.

It works only while the page is open and shows the symbol, and prices can be missed. A page in the background goes on
watching, also one that was opened there and never seen. After a lost connection, a sleep of the device or a reload it begins anew, and never says that a price was
reached which it has not seen. Of several tabs only one tells of an alert. Clearing the data of the browser deletes the
alerts, and no other device has them. `removeLocalData(user)` deletes them too.

While an alert waits, the module opens one more `subscribeBars` for the symbol and interval of the chart. Each price has to
come with `onBar`: a datafeed that sends one price per second misses what was between. After a split the prices of the past are
others, and then an alert is not drawn and does not fire until the trader confirms its price. The same holds when your datafeed does not have the
bars from when it was set.

Whenever an alert of the symbol on the chart is not watched for a reason that does not pass by itself, or no prices come for it, a line on the chart says
so, and the list has the reason. It also says when the bars show that a price was reached while nobody watched, for example during a
sleep. Such an alert does not fire afterwards. It waits for the next time, or for the trader.
