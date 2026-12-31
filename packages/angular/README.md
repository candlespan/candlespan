# @candlespan/angular

The charts of Candlespan as a component, for Angular 20, 21 and 22, with zone.js or without. No
price causes change detection.

[Documentation](https://candlespan.com/docs/angular/) · [API](https://candlespan.com/api/angular/) · [Examples](https://candlespan.com/examples/) · [GitHub](https://github.com/candlespan/candlespan)

```sh
npm install @candlespan/core @candlespan/angular
```

If you have no app yet, [New project](https://candlespan.com/docs/angular/#new-project) begins with an
empty folder.

A whole `src/app/app.ts`:

```ts
import { Component } from '@angular/core';
import { CandlespanChart } from '@candlespan/angular';
import type { Bar, ChartOptions, Datafeed } from '@candlespan/core';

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

@Component({
  selector: 'app-root',
  imports: [CandlespanChart],
  template: '<candlespan-chart [options]="options" style="height: 480px" />',
})
export class App {
  protected readonly options: ChartOptions = { symbol: 'DEMO', interval: '1m', datafeed };
}
```

## Real prices

The core brings a datafeed with live prices of Binance, one file to copy. It needs no key:

```sh
cp node_modules/@candlespan/core/examples/angular/src/datafeed.ts src/app/datafeed.ts
```

Then `src/app/app.ts` is only this:

```ts
import { Component } from '@angular/core';
import { CandlespanChart } from '@candlespan/angular';
import type { ChartOptions } from '@candlespan/core';
import { createDatafeed } from './datafeed';

const datafeed = createDatafeed(globalThis); // one for all charts of the page

@Component({
  selector: 'app-root',
  imports: [CandlespanChart],
  template: '<candlespan-chart [options]="options" style="height: 480px" />',
})
export class App {
  protected readonly options: ChartOptions = { symbol: 'BTCUSDT', interval: '1m', datafeed };
}
```

**The prices come from Binance's public API. Anyone who ships it has to check Binance's
terms.** A pair that is halted while the page is open still looks live. What else to know is in
`node_modules/@candlespan/core/examples/README.md`. For a server of your own copy
`node_modules/@candlespan/core/examples/websocket/datafeed.ts`: its first lines say what it
expects of the server, and it gets the address: `createDatafeed('https://prices.example')`.

## More

The documentation is at [candlespan.com](https://candlespan.com/docs/), and in
`node_modules/@candlespan/core/docs/`. [Angular](https://candlespan.com/docs/angular/) shows how to
add volume and other modules, follow the symbol, call the chart, save what a trader sets, put a
component of yours into a panel of the chart, and use it with zone.js and on a server.
[Datafeed](https://candlespan.com/docs/datafeed/) has the rules for your prices, and what to do when the chart stays empty.

All packages of Candlespan have the same version, and need exactly that one of
`@candlespan/core`. Update them together.
