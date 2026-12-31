# Angular

Candlespan is an open source candlestick chart library, and `@candlespan/angular` is its Angular
component, `<candlespan-chart>`. It draws live prices with WebGL2. Its one input
has the options of the chart, and changed options change the chart that runs. It needs Angular 20, 21
or 22, with zone.js or without. No other package needs Angular.

The package is [on npm](https://www.npmjs.com/package/@candlespan/angular), and its [API](https://candlespan.com/api/angular/)
has every name with its type. Your prices come in through a [datafeed](datafeed.md), and
[indicators](indicators.md) and [drawing tools](drawings.md) are modules that you add.

## Install the Angular chart component

```sh
npm install @candlespan/core @candlespan/angular
```

No app yet? [New project](#new-project) begins with an empty folder.

## Run the complete example

Paste this as the whole `src/app/app.ts`, or into another component of your app, with a selector and
a class name of its own:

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

You see DEMO with one-minute candles, and a new price each second.
**Next, connect your data:** [live prices to try it with](#connect-real-prices), or
[your own server](#your-own-server).

The element is a `block`, and its class, its style and its attributes are yours. Give it a
height: with `min-height` alone the chart has none, and nothing is shown.

### New project

With the [Angular CLI](https://angular.dev/tools/cli). The [versions of Angular](https://angular.dev/reference/versions)
say which Node it needs:

```sh
npx --yes @angular/cli@22 new my-chart --defaults
cd my-chart
npm install @candlespan/core @candlespan/angular
```

`--yes` and `--defaults` answer the questions of npm and Angular. Replace the whole
`src/app/app.ts` with the code above, and delete `app.html`, `app.css` and `app.spec.ts` beside it:
they belong to the page that was there before. Then start it:

```sh
npm start
```

Open the address in the terminal. You see DEMO with one-minute candles, and a new price each second.
Then [connect your data](#connect-real-prices).

## Connect real prices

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
terms.** A pair that is halted while the page is open still looks live, see
[what to know before you copy it](../examples/README.md#moving-a-folder-into-your-own-project).

### Your own server

Copy this file in place of the one above:

```sh
cp node_modules/@candlespan/core/examples/websocket/datafeed.ts src/app/datafeed.ts
```

The import stays, but this `createDatafeed` takes the address of your server:
`createDatafeed('https://prices.example')`. Its first lines say what it expects of the server.
Change `BTCUSDT` to a symbol that your server knows, and read the
[rules for a datafeed](datafeed.md#rules).

## Change the chart with its options

With volume, a symbol that a trader can change on the chart too, and a button that calls the chart:

```sh
npm install @candlespan/core @candlespan/angular @candlespan/indicators
```

```ts
import { Component, computed, input, signal } from '@angular/core';
import { CandlespanChart } from '@candlespan/angular';
import type { ChartOptions, Datafeed } from '@candlespan/core';
import { volume } from '@candlespan/indicators/volume';

@Component({
  selector: 'app-price-chart',
  imports: [CandlespanChart],
  template: `
    <button (click)="symbol.set('ETHUSDT')">ETHUSDT</button>
    <button (click)="box.chart()?.modules?.volume?.set({ color: 'direction' })">Colored columns</button>
    <span>{{ box.state()?.status }}</span>
    <candlespan-chart #box [options]="options()" style="height: 480px" />
  `,
})
export class PriceChart {
  readonly datafeed = input.required<Datafeed>();
  protected readonly symbol = signal('BTCUSDT');
  private readonly modules = [volume()]; // shown when the bars have a `volume`, which those of the first example do not
  protected readonly options = computed(() => {
    const symbol = this.symbol();
    return {
      symbol,
      interval: '1m',
      datafeed: this.datafeed(),
      modules: this.modules,
      onChange: (state) => {
        // Another one than the chart got: a trader has chosen it there.
        if (state.symbol !== symbol) this.symbol.set(state.symbol);
      },
    } satisfies ChartOptions;
  });
}
```

`<candlespan-chart>` has one input, the [options](options.md), and two signals that you only read:

|           |                                                                                                            |
| --------- | ---------------------------------------------------------------------------------------------------------- |
| `chart()` | The [chart](options.md), typed by its modules. `null` before the first rendering is over, and on a server. |
| `state()` | `chart.state`: symbol, interval, status, `live` and the others, from the start. There is no price in it.   |

The chart is created once. When `options` changes, the chart gets what is different, as
`chart.update` does it: another symbol is one load, another theme or language one repaint, and
nothing builds the chart again. A live price causes no change detection.

- **Create `datafeed` and modules once, in a field, and not in a template, a getter or a `computed` that reads other things too.** They are compared by identity. A new datafeed loads all data again, a new module starts from the beginning. One that depends on something is a `computed` of its own: `readonly datafeed = computed(() => createDatafeed(this.server()))`. A new list with the same modules in it is no change.
- **Write `satisfies ChartOptions` behind the options in a `computed`.** Without it TypeScript finds no option with a wrong name there, and takes `'1m'` for any text. A `ChartOptions` as the type of the field works too, but the chart then does not know its modules.
- **Replace an object, do not change it.** An option counts when it is another one: `this.grid.update((grid) => ({ ...grid, vertical: true }))`.
- In a class, `viewChild(CandlespanChart)` is the component. For the types of the modules write `viewChild<CandlespanChart<(typeof this.modules)[number]>>('box')`.
- If a module changes the symbol, the chart shows the new one and your signal still has the old one, so keep it as in the example.
- **Take the symbol of `onChange` only if it differs from the one in the same options**, as in the example. `onChange` also reports a new `status` or `live`, and then your page may have just chosen another symbol that the chart does not know yet: compared with that one, the old symbol would come back.
- `onReadout` can come with every frame. It runs outside of the zone, so write what it gives to an element, see [below](#show-the-last-price-next-to-the-chart).
- **A button of your own acts for the trader, so it calls `set`.** `update` is what the page wants as a default, and does nothing for a trader who has already chosen.

## Use the chart with zone.js

The chart and its requests run outside of the zone, and `onChange`, `onError` and `onSave` run
inside, so your page renders for them and never for a price. Two things are up to you:

- A connection that your datafeed opens before the chart asks for something, for example in a service that starts with the app, belongs outside too, or each of its messages runs change detection: `inject(NgZone).runOutsideAngular(() => new WebSocket(url))`.
- `update`, `reload` and `open` of the chart run outside by themselves, also in a button or in a component in a panel. A module that loads something itself does not: `zone.runOutsideAngular(() => chart.modules.compare?.add('ETHUSDT'))`.

## Render the page on a server

Server rendering (SSR) works: a server renders the empty element, and never asks the datafeed. The
browser takes the element over and draws the chart. The fields of your component run on the server too, where there is no
`window`: write `createDatafeed(globalThis)`, as above. A symbol from the storage of the browser is
not known there: put such a chart into `@defer`, or render the route
[in the browser only](https://angular.dev/guide/ssr).

## Save what a trader sets

`localSaved` keeps in the browser what a trader has set, and where they were:

```ts
import { Component, computed, input, type OnInit, signal } from '@angular/core';
import { CandlespanChart } from '@candlespan/angular';
import type { ChartOptions, Datafeed } from '@candlespan/core';
import { localSaved, type LastView } from '@candlespan/core/storage';
import { volume } from '@candlespan/indicators/volume';

@Component({
  selector: 'app-saved-chart',
  imports: [CandlespanChart],
  template: '<candlespan-chart [options]="options()" style="height: 480px" />',
})
export class SavedChart implements OnInit {
  readonly userId = input.required<string>();
  readonly datafeed = input.required<Datafeed>();
  private readonly modules = [volume()];
  private readonly mine = computed(() => localSaved(this.userId(), 'main'));
  private readonly at = signal<LastView>({ symbol: 'DEMO', interval: '1m' });
  protected readonly options = computed(
    () =>
      ({
        ...this.at(), // the symbol, the interval and the zoom
        datafeed: this.datafeed(),
        modules: this.modules,
        saved: this.mine().saved,
        onSave: this.mine().save,
        onChange: (state) => {
          this.mine().moved(state);
          this.at.set({ symbol: state.symbol, interval: state.interval, barWidth: state.barWidth });
        },
      }) satisfies ChartOptions,
  );

  ngOnInit() {
    this.at.update((at) => this.mine().last ?? at);
  }
}
```

- **A chart belongs to one user.** Give each a component of its own, for example with `@for (id of [userId()]; track id) { <app-saved-chart [userId]="id" [datafeed]="datafeed" /> }`. Otherwise the next user goes on with the settings of the one before.
- `saved` and `barWidth` count when the chart is made. Later ones change nothing: `chart.open(saved)` shows another text.
- Without `onSave` the chart remembers what has changed. An `onSave` that comes later gets all of it. If it throws, `onError` hears of it, and the next change is told together with this one.
- To store on your own server, hand over your own `saved` and `onSave`, see [A place of your own](saving.md#a-place-of-your-own).

## Show the last price next to the chart

`onReadout` has the last price that the chart shows, and says whether it is live. Write it to the
element, so that no component renders for a price:

```ts
import { Component, computed, type ElementRef, input, viewChild } from '@angular/core';
import { CandlespanChart } from '@candlespan/angular';
import type { ChartOptions, Datafeed } from '@candlespan/core';

@Component({
  selector: 'app-chart-with-price',
  imports: [CandlespanChart],
  template: '<p #price></p><candlespan-chart [options]="options()" style="height: 480px" />',
})
export class ChartWithPrice {
  readonly symbol = input.required<string>();
  readonly datafeed = input.required<Datafeed>();
  private readonly price = viewChild.required<ElementRef<HTMLElement>>('price');
  protected readonly options = computed(
    () =>
      ({
        symbol: this.symbol(),
        interval: '1m',
        datafeed: this.datafeed(),
        onReadout: (readout) => {
          this.price().nativeElement.textContent =
            readout && `${readout.last.text}${readout.live ? '' : ' (not live)'}`;
        },
      }) satisfies ChartOptions,
  );
}
```

What it does while nobody sees the chart is in
[The last price for your page](datafeed.md#the-last-price-for-your-page).

## Put an Angular component into a panel or a dialog

`chartContent` turns a component of yours into the `content` of a
[panel or a dialog](custom-panel-and-dialog.md). The component gets the input `chart`, and
`chartState` follows its symbol:

```ts
import { Component, computed, input } from '@angular/core';
import { CandlespanChart, chartContent, chartState, type CustomChart } from '@candlespan/angular';
import type { ChartOptions, Datafeed } from '@candlespan/core';
import { customPanel } from '@candlespan/core/custom-panel';

@Component({ selector: 'app-news', template: '<p>News about {{ state().symbol }}</p>' })
export class News {
  readonly chart = input.required<CustomChart>();
  protected readonly state = chartState(this.chart);
}

@Component({
  selector: 'app-chart-with-news',
  imports: [CandlespanChart],
  template: '<candlespan-chart [options]="options()" style="height: 480px" />',
})
export class ChartWithNews {
  readonly datafeed = input.required<Datafeed>();
  private readonly modules = [customPanel({ name: 'news', title: 'News', content: chartContent(News) })];
  protected readonly options = computed(
    () =>
      ({
        symbol: 'DEMO',
        interval: '1m',
        datafeed: this.datafeed(),
        modules: this.modules,
      }) satisfies ChartOptions,
  );
}
```

- Call `chartContent` in a field or a constructor, where `inject()` works. The component finds the services and providers of the one that calls it.
- The component is created when the panel opens and destroyed when it closes, or with the chart. With `keep: true` it stays while the panel is closed.
- In a dialog the first field gets the focus.
- `chart()` is what every [content](custom-panel-and-dialog.md#the-content) gets.
- If the component throws while it is created or first rendered, only the panel shows that, with a button to try again, and `onError` hears of it. A later error in its template does the same from Angular 22.3 on. Before that, it reaches the `ErrorHandler` of your app. An error in a handler of an event always goes there, and the panel stays with all that was typed.

## When something is not right

[What you see, and what to do](datafeed.md#what-you-see-and-what-to-do) explains what the chart itself says.
The answers here are about the Angular code around it.

### Why does it keep loading again?

- **The datafeed is made in every check.** Create it [once, in a field](#change-the-chart-with-its-options). When it changes five times within 10 seconds, the console says so once, and from then on the component waits before it asks the newest datafeed for anything: 1 second, then 2, and up to 30. A change of the symbol or the interval waits for nothing.
- **A list of modules is made in every check.** When modules fail, or report errors, a list that changes as often waits 2 seconds.
- **The chart was away.** One that you hide with CSS stays, with its live data. With `@if` it is destroyed, and a new one is created when it is shown again.

### Why is the chart blank?

- **No height.** With `min-height` alone the chart has none, and the console says so. [Height](embedding.md#height) shows what to write, also in a flex column.
- **An option that the chart refuses**, for example an unknown `timezone` or an empty `symbol`. The error reaches the `ErrorHandler` of your app. The chart stays as it was until the options are good again. If the symbol is not known yet, leave the chart out with `@if (symbol())`.
- **No WebGL2.** The chart says "WebGL2 is not available in this browser" then. It needs a [newer browser](../README.md#browsers), or one with hardware acceleration turned on.
