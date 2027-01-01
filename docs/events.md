# Trades and events

What a trader has bought and sold, dividends, earnings, splits, news and kinds of
your own, at the bars where they belong. `@candlespan/events` needs nothing but the core.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { events } from '@candlespan/events';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const symbolId = 'XNAS:DEMO'; // the `id` that your datafeed gives
  return createChart(container, {
    symbol: 'DEMO',
    interval: '1D',
    datafeed,
    modules: [
      events({
        available: ['trade', 'dividend', 'rating'],
        source: [
          {
            symbolId,
            id: 'a',
            kind: 'trade',
            side: 'buy',
            time: Date.parse('2026-03-16T14:05Z'),
            price: 102.5,
            quantity: { units: 3, unit: 'shares' },
          },
          { symbolId, id: 'b', kind: 'dividend', time: '2026-03-17', amount: 0.6, currency: 'USD' },
          { symbolId, id: 'c', kind: 'rating', time: '2026-03-19', title: 'Upgraded' },
        ],
        looks: { rating: { label: 'Ratings', mark: 'R' } },
      }),
    ],
  });
}
```

A buy is a triangle below its price, and a sell one above it. Everything else stands in a row at the
lower end of the plot. What would stand too near for a finger shares one sign with a count. Where
there is only a mouse, trades can stand closer to each other. A press on
a sign says what it is, and the button **Events** lists all that is in sight, what is coming in
the next 30 days, and has a switch for each kind.

## The kinds

Each event has an `id`, the `symbolId` and a `time`. The `id` is unique for its symbol over all kinds,
and stays when you correct the event.

| `kind`           |                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------- |
| `trade`          | `side`, `price`, `quantity: { units, unit }`. One for each execution, never an average. |
| `dividend`       | `amount` for one share and `currency`. The time is the ex-date.                         |
| `earnings`       | `period`, and `detail` if you like. `time: null` while the date is not known.           |
| `split`          | `before` and `after`: two for one is 1 and 2.                                           |
| `news` and yours | `title`, and `detail` if you like.                                                      |

A number for a time is an instant in Unix milliseconds. A text like `'2026-03-17'` is a whole trading day at
the exchange. A trade always has its instant.

`available` says which kinds there are, and in which order. Without it they are the five of the table. A name of
your own needs nothing more. For one that comes later name the type first:
`events<'news' | 'rating'>({ available: ['news'] })`.

## The price of a trade after a split

`price` is what was paid, and that is what the trader reads. If your bars are adjusted, the same trade stands at another
price on the chart, and only you know which. Give it as `chartPrice`:

```ts
import type { ChartEvent } from '@candlespan/events';

export const bought: ChartEvent<'trade'> = {
  symbolId: 'XNAS:DEMO',
  id: 'a',
  kind: 'trade',
  side: 'buy',
  time: Date.parse('2026-03-16T14:05Z'),
  price: 102.5,
  chartPrice: 51.25, // after a split of two for one
  quantity: { units: 3, unit: 'shares' },
};
```

Without `chartPrice` you promise that both are the same. With `null` nobody knows it, and the trade
stands in the row and says so.

## From your server

A list has everything at once. For a long history give a class. It is asked for the dates in sight,
with a screen more on both sides, and for the next 30 days. For a trader who looks far back these are two requests at once, so
nobody asks for the years between. The next 30 days are not asked for again while `watch` is connected. If the last bar is older
than 30 days, as that of a symbol that is gone, what came after it is not asked for:

```ts
import type { ChartEvent, EventChange, EventRequest, EventSource } from '@candlespan/events';

declare const socket: { on(channel: string, on: { message(message: any): void; close(): void }): () => void };

export class AccountEvents implements EventSource {
  private readonly account: string;

  constructor(account: string) {
    this.account = account;
  }

  async getEvents({ symbolId, available, from, to }: EventRequest, signal: AbortSignal): Promise<ChartEvent[]> {
    const query = new URLSearchParams({ symbolId, kinds: available.join(), from: `${from}`, to: `${to}` });
    const answer = await fetch(`/accounts/${this.account}/events?${query}`, { signal });
    if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
    return answer.json();
  }

  // What happens from now on, such as a new fill.
  watch(symbolId: string, tell: (change: EventChange) => void, lost: () => void) {
    return socket.on(`fills:${symbolId}`, { message: (fill) => tell({ changed: [fill] }), close: lost });
  }
}
```

- `from` counts and `to` does not. An answer is all of this range, and what is missing in it is gone. If your server
  gives pages, collect them first. What has no date belongs into every answer.
- `watch` is called before the first `getEvents`, so nothing falls between them. `tell` takes new ones, corrected ones with
  the `id` they had, and `removed` ids. It counts over an answer that was asked for earlier.
- An answer with a mistake in it is not shown at all: `onError` says what is wrong, the chart says "Events unavailable", and the
  list has **Retry**. The same after 30 seconds without an answer.
- If only the second request fails, for the next 30 days, the events in sight are shown. `onError` hears of it, and the list says
  "Upcoming events unavailable" and has **Retry**.
- After `lost` the marks stay, and the list says that nothing new arrives. When your connection is back, call
  `chart.modules.events.reload()`. It ends `watch`, begins it again and asks again.

## Another account

A source belongs to one account. Before another person signs in, or on sign-out, take it away:

```ts
import type { EventsApi, EventSource } from '@candlespan/events';

// Your class from above.
declare const AccountEvents: new (account: string) => EventSource;

export const signOut = (events: EventsApi) => events.update({ source: [] });
export const signIn = (events: EventsApi, account: string) => events.update({ source: new AccountEvents(account) });
```

From that call on nothing of the old account is shown, also not from an answer that is still on its way. With another
`datafeed` the chart shows no events until you give the source that belongs to it, because the same id can be another company there.

## What happens with a press

`onPress` hears of the one that a trader has chosen, on the chart or in the list. With `preventDefault()` your page does the rest.
`popup` fills our dialog in place of our facts, and returns what cleans up:

```ts
import { events } from '@candlespan/events';

declare function openReport(id: string): void;

export const module = events({
  onPress({ event, preventDefault }) {
    if (event.kind !== 'earnings') return;
    preventDefault();
    openReport(event.id);
  },
  popup({ event, element, signal }) {
    element.textContent = 'Loading';
    void fetch(`/events/${event.id}`, { signal })
      .then((answer) => answer.text())
      .then(
        (text) => void (element.textContent = text),
        () => void (element.textContent = 'Not available'),
      );
  },
});
```

## Options

|                    |                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `source`           | A list or your class. Default: none.                                                                                                                                                             |
| `available`        | The kinds, in their order.                                                                                                                                                                       |
| `hidden`           | Kinds that are off until the trader switches them on.                                                                                                                                            |
| `looks`            | For each kind `label`, `mark` (one letter), `color` (one, or a function of the event) and `text` (a function that gives a short text in place of ours).                                          |
| `controls`         | `false`: no button of ours, and no item in the context menu. Open the list with `chart.modules.events.open(button)`, [as our other lists](using-modules.md#open-our-lists-from-your-own-button). |
| `onPress`, `popup` | See above.                                                                                                                                                                                       |

`chart.modules.events.update({ source })` changes them later. What you do not name stays.

What a trader switches off is a [setting](saving.md) of the layout, `events.hidden`. Read it with `now`, hear of it with `watch`,
and change it for the trader with `set({ hidden: ['news'] })`. With `fixed: ['events.hidden']` there are no switches. Events are never stored.

## Where something stands

- On bars of a day and longer an event stands at the bar whose period has its trading day, and on shorter ones at the bar that has its time.
- What happened between two bars, such as news of a weekend, stands at the next one, with a hollow sign and "Before this bar".
  A trade from there never stands at a price.
- What is after the last bar is only in the list, until its bar comes.
- With [trading hours](datafeed.md#trading-hours) in your datafeed a Sunday evening belongs to Monday.
- Leave the module out where the times of the bars are made up, as those of Renko bricks are.
