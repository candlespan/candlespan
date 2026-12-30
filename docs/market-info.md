# Market info

Tells a trader whether the market is open, when that changes, its hours, and what else you
know about it. As long as the market is not certainly open, a line on the chart says so. A
button opens a panel beside the chart, or below a narrow one. On a phone it can stand in
the list [More](more.md), with that line below its name.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { marketInfo, type MarketInfo, type MarketSource } from '@candlespan/market-info';

declare const api: { get(url: string, init: { signal: AbortSignal }): Promise<any> };

class Markets implements MarketSource {
  async info(symbolId: string, signal: AbortSignal): Promise<MarketInfo> {
    const market = await api.get(`/markets/${encodeURIComponent(symbolId)}`, { signal });
    return {
      description: market.name,
      exchange: market.exchange,
      base: market.base,
      hours: market.hours,
      status: market.halted ? { state: 'halted', reason: market.reason } : null,
    };
  }
}

export const show = (container: HTMLElement, datafeed: Datafeed) =>
  createChart(container, {
    symbol: 'EURUSD',
    interval: '1h',
    datafeed,
    modules: [marketInfo({ source: new Markets() })],
  });
```

Every field is optional, and `{}` is an answer too. What you do not mention has no row. The
module only shows: it allows and blocks no order.

## Hours

As in [the datafeed](datafeed.md#trading-hours), and a day can have phases and a name:

```ts
import type { DayPhases, MarketHours } from '@candlespan/market-info';

const day: DayPhases = { before: ['04:00-09:30'], main: ['09:30-16:00'], after: ['16:00-20:00'] };

export const hours: MarketHours = {
  week: { mon: day, tue: day, wed: day, thu: day, fri: day },
  exceptions: {
    '2026-12-24': { name: 'Christmas Eve', main: ['09:30-13:00'] },
    '2026-12-25': { name: 'Christmas', main: [] },
  },
};
```

There is a fourth phase, `night`. `timezone` is the clock that they are written in, and
else that of the symbol.

The chart itself takes hours only from the datafeed, and never reads these. If your class
gives none, the panel shows those of the datafeed, with a `≈`. Serve both from one table: when
your class has a main session on a day on which the datafeed is closed, `onError` hears of it.

## When "open" has a `≈`

A chart that says "open" while the market is closed is worse than one that says nothing. So
the market is only open without a doubt if your class says all of this:

- its hours say so,
- `exceptions` are there, and go on to that day,
- `status` is null, which promises that you would tell a halt,
- the answer is not old: it is asked again every 5 minutes (`again`) while the page is seen.

Else the chart says "Market state not certain".

`status` counts more than the hours:

| `status`                                   |                                                       |
| ------------------------------------------ | ----------------------------------------------------- |
| `null`                                     | Nothing special. The hours count.                     |
| `{ state: 'halted', reason, back }`        | Until you say something else, also after `back`.      |
| `{ state: 'closed', reason, back }`        | The same, for a storm or a contract that has expired. |
| `{ state: 'open', until, closes, reason }` | Until `until`, and then the hours count again.        |

Times are Unix milliseconds. Give your class a `time()` if your server knows the time better
than the devices of your traders: a clock that is wrong by an hour makes the state wrong too.

## Halts at once

Without `watch` a halt comes with the next answer. With it at once:

```ts
import type { MarketInfo, MarketSource } from '@candlespan/market-info';

declare const socket: { on(name: string, on: { message(message: any): void; close(): void }): () => void };

export class LiveMarkets implements MarketSource {
  info = (): MarketInfo => ({});
  // Your server sends the present state first, and again when the connection is back.
  watch = (symbolId: string, tell: (changed: MarketInfo) => void, lost: () => void) =>
    socket.on(`halt:${symbolId}`, {
      message: ({ halt }) => tell({ status: halt ? { state: 'halted', reason: halt.reason } : null }),
      close: lost,
    });
}
```

`tell` gets the fields that have changed, each one whole. A field counts until you tell it
again, or until a later answer of `info` names it.

## Rows of yours

```ts
import type { FactGroup } from '@candlespan/market-info';

export const groups: FactGroup[] = [
  {
    title: 'Your account',
    rows: [
      { label: 'Margin', value: 20, unit: '%' },
      { label: 'Next rollover', value: new Date('2026-12-28T22:00Z') },
      { label: 'Next dividend', value: { day: '2027-02-12' } },
      { label: 'Price step', replaces: 'step', value: 0.05 },
      { label: 'Key information document', value: 'PDF', link: 'https://example.com/kid.pdf' },
    ],
  },
];
```

A number is written in the language of the chart, a `Date` on its clock. A `day` has no time
and never moves. `null` is "Not known". The labels that your editor suggests are translated,
others if the texts of your [language](theme-and-language.md) have them. A link opens beside the page,
and only `https:` and `http:` are links.

## Options

|            |                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `source`   | Your class. One object serves all charts of a page.                                                                                                          |
| `place`    | `'side'` or an element of the page. Default `'side'`.                                                                                                        |
| `controls` | `false`: only your code opens the panel, with `chart.modules.marketInfo.open(button)`, [as our lists](using-modules.md#open-our-lists-from-your-own-button). |
| `notice`   | `false`: no line on the chart. Then nobody sees a halt while the panel is shut.                                                                              |
| `without`  | What the panel leaves out: `'state'`, `'hours'`, `'base'`, `'currency'`, `'step'`.                                                                           |
| `pinned`   | A text or an element that is always seen at the lower end of the panel, for a risk warning.                                                                  |
| `again`    | Milliseconds until it asks again. Default 300000. 0: never by the clock.                                                                                     |
| `onLink`   | Gets the press on a link in place of ours: in an app, or for a document behind a sign-in.                                                                    |

`chart.modules.marketInfo.update({ notice: false })` changes them later.

When another person signs in or out, call `update({ source: new Markets() })` with a new object:
all facts leave first. `reload()` keeps what is there, and that can be the margin of the last person.

## A panel of yours

`now` has everything as data, and `watch` calls you at every change:

```ts
import type { MarketInfoApi } from '@candlespan/market-info';

export const light = (market: MarketInfoApi, element: HTMLElement) =>
  market.watch(() => {
    const { state } = market.now;
    element.textContent = state ? `${state.certain ? '' : '≈ '}${state.is}` : '…';
  });
```

With `controls: false` and `notice: false` the module shows nothing itself.
