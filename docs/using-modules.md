# Use modules

A module adds something to one chart. [Theme and language](theme-and-language.md),
[volume](volume.md), [volume by price](volume-studies.md), [indicators](indicators.md), the [quote](quote.md), the [interval menu](interval-menu.md), [a button](custom-button.md), [a panel or a dialog of yours](custom-panel-and-dialog.md), [the menu of a right click](context-menu.md) and the
[symbol search](symbol-search.md) are modules, and you can
[write your own](modules.md) or install one of somebody else. The [table in the README](../README.md)
says which package has which.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search';
import { light, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';

export async function show(container: HTMLElement, datafeed: Datafeed, search: SymbolSearch) {
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [
      theme(light),
      symbolSearch({ search }),
      volume(),
      // Its code is loaded when the chart is there already.
      () => import('@candlespan/indicators').then(({ indicators, rsi, sma }) => indicators({ available: [sma, rsi] })),
    ],
  });
  chart.modules.volume?.update({ color: 'direction' });

  const { indicators } = await chart.ready();
  indicators.add({ id: 'sma', inputs: { length: 50 } });
}
```

`update` is what the page wants as a default, and does nothing for a trader who has
already chosen. A button of your own acts for the trader, so it calls
[`set`](volume.md).

## The list

- The order counts. Of layers in the same place the later one is on top, and panes and elements above the chart appear in the order of the list. It also decides between several [themes or languages](theme-and-language.md).
- Buttons stand at the right end of the row above the chart. Where the chart is narrower than 640 pixels they are in a dock below it, near the thumb, and their lists open upwards.
- `chart.update({ modules })` compares by identity. Modules in both lists keep running, also in another order. The others leave with everything they have added, and new ones start.
- One module can be in several charts. Each chart has its own settings and its own API.
- An entry can be in a list only once.

## In your own page

Each control of ours, each button and each panel takes an element of your page as
its `place`. So you build the page around the chart, and take from us what you like:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { candles, chartType, line } from '@candlespan/chart-types';
import { quote } from '@candlespan/toolbar/quote';

export function show(shell: HTMLElement, datafeed: Datafeed) {
  const at = (selector: string) => shell.querySelector<HTMLElement>(selector)!;
  const chart = createChart(at('.plot'), {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [quote({ place: at('.header') }), chartType({ available: [candles, line], place: at('.header') })],
  });
  // For your own CSS: `color: var(--candlespan-muted-foreground)`, for example.
  chart.applyTheme(shell);
  return chart;
}
```

- They stand there in the order of the list, as children in the layout of that element, so `display: flex` with a `gap` is enough. They have the colors, the font and the language of the chart, and go with it.
- **Give that element a `position`, for example `relative`,** and a `z-index` above the chart. A list opens down from its lower edge and stays within its width. Below 480 pixels of width the buttons are short.
- `place` can change at any time: `chart.modules.chartType.update({ place })`. Only the form of [`chartSettings`](chart-settings.md) stays where it was made.
  The script editor does too.
- For a bar at the bottom or a rail at the left your CSS moves the lists, with these custom properties on that element:

| Custom property                                       | Default                    |                                                                                  |
| ----------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------- |
| `--candlespan-popup-top`, `--candlespan-popup-bottom` | `calc(100% - 2px)`, `auto` | Where a list begins. The other way round it opens upwards.                       |
| `--candlespan-popup-left`                             | below its button           | Its left edge. Beside a rail, for example `64px`.                                |
| `--candlespan-popup-width`                            | `calc(100% - 16px)`        | How wide a list can be. Beside a rail, for example `300px`.                      |
| `--candlespan-height`                                 | `60vh`                     | How high a list can be.                                                          |
| `--candlespan-button`                                 | `1.125`                    | The height of the buttons, as a part of 32 pixels. `1.375` is good for a finger. |

To begin with a page that is ready, copy a [template](../templates/ledger/README.md):
the header, the buttons, and a dock on a phone, as source of yours.

## Open our lists from your own button

What our buttons open your page can open too, all of it with the same three words, and also with `controls: false`, where there is no button of ours:

```ts
import type { Chart } from '@candlespan/core';
import type { indicators } from '@candlespan/indicators';

export function connect(button: HTMLElement, chart: Chart<ReturnType<typeof indicators>>) {
  button.onclick = () => {
    const { indicators } = chart.modules;
    if (indicators?.isOpen) indicators.close();
    else indicators?.open(button);
  };
}
```

| `chart.modules.`      | `open()` shows                                                                        |
| --------------------- | ------------------------------------------------------------------------------------- |
| `symbolSearch`        | the field with its matches                                                            |
| `intervalMenu`        | the intervals                                                                         |
| `chartType`           | the chart types                                                                       |
| `priceScale`          | the scales                                                                            |
| `indicators`          | what can be added                                                                     |
| `indicators.settings` | the form of one indicator: `open(item, button)` with an `item` of `indicators.active` |
| `compare`             | the field that adds a symbol                                                          |
| `navigation`          | the calendar                                                                          |
| `layouts`             | the layouts                                                                           |
| `drawings.list`       | the list of drawings, always at its place in the plot                                 |
| `events`              | the list of [trades and events](events.md), a dialog over the page                    |
| `alerts`              | the list of [price alerts](alerts.md), a dialog over the page                         |

[`chartSettings`](chart-settings.md#a-form-or-a-button-of-yours) and [`marketInfo`](market-info.md) have the same three words, but their panel stands at its
`place` beside the chart, and a press outside does not close it.
The script editor opens one script with `open(id)`.

- **Where it stands:** `open(button)` opens below that element of your page, or above it where there is more room, and always inside of the window. No box of your page cuts it off. `open()` alone opens at our own button, and in the upper left corner of the chart if there is none.
- **A press on that element does not close it,** so your button can do both, as above. A press anywhere else and Escape close it.
- **The focus** goes back to what had it.
- `open` does nothing where a trader has nothing to choose: while a symbol loads, for a list that the page has [fixed](saving.md), or for an indicator without inputs.
- Inside of a `<dialog>` of your page that was opened with `showModal()` leave the element out, or open that dialog with `show()`: a browser lets nobody press what is outside of a modal one.

## Load them later

An entry can be a function that returns a promise of a module, as above. The
chart and its prices never wait for it.

- The function is called once when the chart starts. Its place in the list decides what is on top of what, not the moment when the code arrives. Only [beside the chart](modules.md#beside-the-chart) the element that came last stands on top.
- The function is called at once, so its code loads at the same time as the first prices. To let these go first, see [below](#after-the-first-candles).
- If the entry leaves the list before that, or the chart is destroyed, the module never starts.
- If loading fails, the legend says `module: error` and `onError` gets `module-failed`. A new function in `update` tries again.
- With a title the trader can see what is missing: `{ title: 'Drawings', load: () => import('@candlespan/drawings').then(({ drawings, trendLine }) => drawings({ available: [trendLine] })) }`. Until that module is attached the legend says `Drawings: loading`, and `Drawings: error` if it fails, also with `legend: false` and in a chart without prices. The title is [translated](theme-and-language.md) like every other text. `load` is called once per chart. Keep the entry in a variable if you list it again in `update`: a new object loads again, also with the same content, and for an entry that was written in the list itself the types take no other title.
- An element that arrives late makes room for itself above or beside the chart, which gets a little smaller then. If that is in the way, list the modules with such elements directly. The same goes for a [theme](theme-and-language.md). For a language [wait for its file](theme-and-language.md#load-only-the-language-of-the-trader) before you create the chart.
- To load the chart itself later, use `await import('@candlespan/core')`. Importing any part of candlespan does nothing on its own.

### After the first candles

[`onReadout`](options.md#what-the-chart-shows) is called with a price once the candles are there. So on a slow connection
the code of a module can wait for that:

```ts
import { createChart, type Datafeed } from '@candlespan/core';

export function showCandlesFirst(container: HTMLElement, datafeed: Datafeed) {
  let show = () => {};
  const candles = new Promise<void>((resolve) => (show = resolve));
  return createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    onReadout: (readout) => readout && show(),
    modules: [() => candles.then(() => import('@candlespan/indicators/volume')).then(({ volume }) => volume())],
  });
}
```

Leave the title out here: with one the legend would say "loading" for all of that time, also while your server is down.

## The API of a module

`chart.modules` has a key for every module with an API.

- `chart.modules.x` is `undefined` while the code of the module loads, after it failed and after it left the list. If you keep an API longer than that, its functions do nothing and return `undefined`. Those of a part of it, such as `indicators.sets`, may throw instead, because the chart is gone.
- What a function of an API throws reaches you, and the module stays.
- `chart.ready()` waits until every module of the list is attached. It rejects with the `ChartError` of the first one that failed, or with an `AbortError` when the chart is destroyed. The chart never waits for it. What it gives has the APIs that are there at that moment, and to read another name throws.

## What not to import

`@candlespan/core/internal/` has what the packages share. Its paths have the version in them and
are others in each release, so all packages of a page have the same version. If a build or
Node does not find `@candlespan/core/internal/needs-core-…`, install the version that stands there. Everything
for you has a name without `internal`.

## Types

The types follow from the list. A name that is not in it is a compile error.

- A variable, field or ref for a chart with any modules has the type `Chart`, not `ReturnType<typeof createChart>`. Through a plain `Chart` you can take all `modules` away but not list any, because nobody knows which ones it takes. A wrapper that hands on all options, for example for Vue or Angular, keeps a `Chart<ModuleEntry>`. Its `update` takes every option except `saved` and `barWidth`, which count only at the start and throw there, so leave these two out before you hand your options on.
- A list typed as `ModuleEntry[]` gives no keys.
- `update({ modules })` takes the kinds of modules that the chart was created with. To add others later, make a list of all that the chart can ever have, `const all = [volume(), indicators({ available })]`, and write `createChart<(typeof all)[number]>(...)`. The type of `ready()` then has all of them. To read one that is not in the chart's list, because a condition or `update` left it out, is a `TypeError` with its name, so nothing in there is `undefined`. For a module that can be missing write `await chart.ready()` and then `chart.modules.volume?.update(...)`.
- To keep a chart in a field and give it other modules later, take the type from the function that makes the list, as below.
- If TypeScript says that `chart` implicitly has the type `any` (TS7022), a function in the options uses `chart`, whose type follows from these options. Declare what it needs before, `let api: IndicatorsApi | undefined`, and set it after `createChart`.
- A chart created without `modules` takes any module later, but has no keys for them, and the compiler does not check there what a function loads.

```ts
import { createChart, type Chart, type Datafeed } from '@candlespan/core';
import { dark, light, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';

const columns = volume();
const modulesIn = (look: 'dark' | 'light') => [theme(look === 'dark' ? dark : light), columns];

export class PriceView {
  private readonly chart: Chart<ReturnType<typeof modulesIn>[number]>;

  constructor(container: HTMLElement, datafeed: Datafeed) {
    this.chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: modulesIn('dark') });
  }

  setLook(look: 'dark' | 'light'): void {
    this.chart.update({ modules: modulesIn(look) });
  }
}
```

## When one fails

A module that throws is removed with everything it has added. The candles, the
prices and the other modules go on. The legend says which one it was, for example
`volume: error`, because a trader has to know that something is missing. It uses
the title of the entry, else the title of the module, else its name. `onError`
gets an error:

| `error.code`    | `error.message`                                                                     | What happened                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `module-failed` | `Module "volume" failed: ...`                                                       | It threw, or an async function of it rejected, and it is gone. It comes back when you list a new one, with what the trader has set in it. |
| `module-failed` | `The module "Drawings" could not be loaded: ...`, or `A module ...` without a title | The function in the list failed.                                                                                                          |
| `module-error`  | `Module "volume": ...`                                                              | It reported a problem and goes on.                                                                                                        |

`error.module` is the name of the module and never a title, `undefined` for one
that could not be loaded, and `error.cause` is what was thrown or reported.

`onError` hears of at most 20 errors of modules in one task, one after the other.
The rest follows in the next task. So a page that answers a failure with a new
list that fails again does not block itself. While 100 errors wait, for example
in a hidden tab, every new `module-error` is dropped.

## Trust

**A module can do everything that your page can do.** It runs in the same page,
so it can read what is on it, send requests and change it. Install a module of
somebody else only if you trust its author, as with any npm package. The chart
protects itself against errors of a module, not against a module that means harm.
Do not run code of your users as a module.
