# Indicators

The integrator lists the indicators that exist. The trader decides which of them
are on the chart, and with which settings.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const studies = indicators({
    available: [sma, ema, rsi, macd],
    initial: [{ id: 'sma', inputs: { length: 50 } }],
  });
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });
}
```

A button above the chart opens a menu with everything in `available`. The legend
has buttons to configure and to remove each indicator. What a trader types is on
the chart at once. A value that does not fit says why, and the chart goes back to
what it had before. After a removal a row says which indicator is gone, and its
"Undo" brings it back as it was. The row goes after 10 seconds, but not while
the mouse or the focus is on it, or with the next change of the list. Once
the list is another one than yours, the menu also has "Default". All of it works
with a mouse, with touch and with the keyboard, in the colors and the language of the chart.

| Option      | Default  |                                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `available` | required | What can be added to a chart.                                                                                                                                                                                                                                                                                                                                     |
| `initial`   | none     | What a trader has who has never changed the list, as `{ id, inputs }[]`. Inputs that are missing take their default. An id that is not in `available`, or an input that its indicator does not have, is a compile error. A list from elsewhere has any ids: `indicators<Available>({ available, initial: list })`. It is copied once, when you call `indicators`. |
| `onChange`  | none     | Gets the whole list as `{ key, id, inputs }[]` after every change, whoever made it. To store the list you do not need it, see below.                                                                                                                                                                                                                              |
| `sets`      | none     | Whole lists of indicators by name, yours and those that a trader saves. See [below](#sets-of-indicators).                                                                                                                                                                                                                                                         |
| `controls`  | `true`   | Whether traders can add, configure and remove indicators. With `false` only your code can, and nothing of this module is above the chart. Your page can still [open our list](using-modules.md#open-our-lists-from-your-own-button) for them.                                                                                                                     |
| `denied`    | none     | Indicators of `available` that this customer does not have, each with the reason: `{ 'acme/trend': 'Not for your account' }`. See [below](#lock-some-for-a-customer).                                                                                                                                                                                             |
| `onDenied`  | none     | Called with the id when a trader picks a denied one in the menu.                                                                                                                                                                                                                                                                                                  |
| `place`     | `'end'`  | Where the button stands: `'top'`, `'end'` or [an element of your page](using-modules.md#in-your-own-page).                                                                                                                                                                                                                                                        |
| `legend`    | `true`   | Whether each indicator has a row with its values. Without it there are no buttons to configure or remove one. An indicator that fails always has a row.                                                                                                                                                                                                           |

## Save them for a user

The chart keeps the list with everything else that a trader sets. Store what
`onSave` gives and give it back as `saved`, see [Save what a trader sets](saving.md).

- As long as the trader has not changed the list, `initial` counts, and nothing of it is stored. So a new `initial` reaches everybody who has never changed theirs. To give one trader a list that you have stored yourself, put it into `saved`: `{ layout: { indicators: { active: list } } }`.
- Every entry has a `key` that never changes. By it a change of the length stays a change of the same indicator, also in another tab.
- An entry can have more in it, such as a `name`. If you keep the list yourself, keep all of it, and give it back as it was.
- A saved entry is shown also when its definition has changed since: an input that is gone goes, and one that does not fit any more takes its default. `onError` hears once what that was, and what is stored stays until the trader changes this indicator. In `initial` and in `add` such an input is a mistake of yours: `initial` does not show the entry, and `add` throws.
- An entry that cannot be shown, because its `id` is not in `available`, stays in the list as it was stored. `onError` hears of it, and its row in the legend says so, with a button that removes it. Once it fits again it is shown at its place.
- Several charts can share one module. Each has a list of its own, and all of them the same `initial`.
- `onChange` and `onSave` come for every key and every move in the color picker that gives a value that fits. If `onChange` throws, `onError` gets that, and the indicators stay on the chart.

## Change them from your code

`chart.modules.indicators` changes one chart:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { indicators, rsi, sma } from '@candlespan/indicators';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const studies = indicators({ available: [sma, rsi], controls: false });
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });

  const api = chart.modules.indicators;
  const added = api?.add({ id: 'rsi', inputs: { length: 7 } }); // 'macd' would be a compile error here
  if (added) api?.change(added, { inputs: { length: 21 } }); // the other inputs stay
  for (const item of api?.active ?? []) if (item.id === 'sma') api?.remove(item);
  api?.reset(); // the list is `initial` again
  if (api?.canUndo) api.undo(); // as if nobody had called reset
  api?.update({ controls: true });
}
```

- `add`, `change` and `remove` throw for a wrong argument and change nothing then. The message has the reason in English. Removing an item twice is not an error. In `change`, what is missing or `undefined` stays as it is, also in `inputs`.
- `open(button)` shows the list of what can be added, and `settings.open(item, button)` the form of one item, [at a button of yours](using-modules.md#open-our-lists-from-your-own-button). Both have `close()` and `isOpen`.
- `active` also has the entries that cannot be shown. They can be hidden and removed, but their inputs cannot change.
- `change(item, { hidden: true })` hides an indicator. It stays in the list, with `hidden: true`, and its row has a button that shows it again. Traders do it with [the menu of a right click](context-menu.md). An entry of `initial` can have `hidden: true` too.
- `undo()` takes back the last removal, `reset` or [set](#sets-of-indicators), until the list changes again, whoever changes it. `canUndo` says which of them it would be, `'removed'`, `'reset'` or `'set'`, or `null`. The indicator comes back at its place, with its inputs. The chart has a row for it. With `controls: false` it has none, and these two are for a button of yours.
- `update(options)` takes every option except `initial` and `sets`. What you leave out stays as it is, and `undefined` puts an option back to its default: `update({ onChange: undefined })` at logout ends the saving. `available` has none. After `update({ available })` everything on the chart stays, and can still be configured and removed. There is one exception. An indicator that came from a list which is loaded later, such as one from your server, is not drawn while that list is missing in `available`, because the chart would not notice if the list withdrew it. The new list is for what is added next, and for entries that were waiting for it.

### Read the numbers

`valuesOf` gives what an indicator says now, and `watchValues` tells you each time it
says something else:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { indicators, rsi } from '@candlespan/indicators';

export function show(container: HTMLElement, datafeed: Datafeed, notify: (text: string) => void) {
  const studies = indicators({ available: [rsi], initial: [{ id: 'rsi' }] });
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });

  const api = chart.modules.indicators;
  const item = api?.active[0];
  if (!api || !item) return chart;
  console.log(api.valuesOf(item)); // null now, later { time, closed: false, values: { value: 71.24 } }
  const end = api.watchValues(item, ({ closed, values: { value } }) => {
    if (closed && typeof value === 'number' && value > 70) notify(`RSI ${value.toFixed(1)}`);
  });
  addEventListener('pagehide', end);
  return chart;
}
```

- `values` has the plots of the definition by name: a number, the text of a mark, or `null` for none.
- They are about the newest bar. With `closed: false` the next price can change them. When a bar ends, you hear of it with `closed: true` first, and then of the next one. An indicator with [bars of another symbol](#bars-of-another-symbol) says it only when no bar of that one can change the value any more, which can be after the first price of the next bar.
- A [study from your own server](#a-study-from-your-own-server) tells of the last bar that it has answered for. With `runs: 'price'` it says `closed: true` once it has answered for the last price of that bar, which can be after the next one has opened.
- Both take an item of `active`, also after its inputs have changed.
- **A hidden chart calculates nothing**, for example in a tab in the background, so this is for what your page shows beside the chart. An alert that somebody relies on belongs on your server.

## Sets of indicators

A trader saves the indicators of a chart as "Morning", with their settings and colors, and puts them on another
chart with one press. You can offer sets of your own beside them:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { ema, indicators, rsi } from '@candlespan/indicators';
import { indicatorSets } from '@candlespan/indicators/sets';

export function show(container: HTMLElement, datafeed: Datafeed, userId: string) {
  const sets = indicatorSets({
    user: userId,
    available: [{ id: 'trend', name: 'Trend', active: [{ id: 'ema', inputs: { length: 12 } }, { id: 'rsi' }] }],
  });
  const studies = indicators({ available: [ema, rsi], sets });
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });
}
```

"Indicator sets" is then the first item of the menu of the indicators, and stands in the [menu of a right
click](context-menu.md). A set takes the place of all indicators of this chart. The symbol, the zoom, the volume and the
drawings stay. A row says which set it was, and its "Undo" brings the old list back.

| Option      | Default           |                                                                                                                                                                                                |
| ----------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`      | this or `storage` | Your id of the trader, one that never changes. Their sets are in this browser then, under this id. [`removeLocalData(user)`](saving.md) takes them away.                                       |
| `storage`   | this or `user`    | Your server in the place of the browser. `null`: nobody can save, and there are only yours.                                                                                                    |
| `available` | none              | Sets of yours, each with an `id`, a `name` and `active`, a list like `initial`. Inputs that are missing follow the default of the day on which the set is used. A wrong id is a compile error. |
| `onError`   | `console.error`   | Hears what your storage throws, as a [`ChartError`](options.md#errors).                                                                                                                        |

- **What is not as it was saved is said first.** An indicator that is gone or [denied](#lock-some-for-a-customer), an input that does not fit any more, or one from a list that somebody has changed: the list says what is different, and the chart stays until the trader presses "Use available". The saved set stays as it is.
- A trader can choose one set for new charts. It comes to a chart without anything saved, in the place of `initial`, if it can be used as it is and arrives within two seconds. If not, a line in the chart says why. Only when your storage fails there is no line, because nobody knows then whether there is such a set.
- With [`layouts`](layouts.md) only the first layout of a trader begins with that set, in any order of the modules. A layout that is there already never gets it, also when it loads slowly.
- To save, rename, update or delete a set changes no chart. A chart that has used a set does not follow it.
- Call `indicatorSets` once for all charts of a trader. They share it, and hear of each other's changes.

### From your code

`chart.modules.indicators.sets` does all that the list does, also with `controls: false`:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { ema, indicators } from '@candlespan/indicators';
import { indicatorSets } from '@candlespan/indicators/sets';

export function show(container: HTMLElement, datafeed: Datafeed, button: HTMLButtonElement) {
  const studies = indicators({ available: [ema], controls: false, sets: indicatorSets({ user: 'guest' }) });
  const chart = createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });
  const sets = chart.modules.indicators?.sets;
  button.addEventListener('click', () => sets?.open(button));
  const end = sets?.watch(() => (button.textContent = `Sets: ${sets.now.available.length}`));
  if (end) addEventListener('pagehide', end);
  return chart;
}
```

- `now` has the sets as `available`, those of the trader first, and `defaultId`, `loading`, `saving`, `problem` and `canSave`. `watch` calls at once and after every change.
- `use(set)` returns `null` when the set is on the chart. Otherwise it changes nothing and returns `{ reasons, active, apply }`: show the reasons, and call `apply()` if the trader agrees. It throws if anything has changed since.
- `save(name)`, `rename(set, name)`, `replace(set)`, `remove(set)` and `setDefault(set)` resolve once it is stored. They reject with a message for the trader, in the language of the chart.
- `update({ available })` gives this chart other sets of yours. The other charts keep theirs, and a new one begins with those that `indicatorSets` got: call it on each chart, or make another `indicatorSets`.

### On your server

`storage` keeps one row per trader, and never has to look into `value`:

```ts
import { ema, indicators } from '@candlespan/indicators';
import { indicatorSets, type SetStorage } from '@candlespan/indicators/sets';

async function ask<T>(signal: AbortSignal, body?: string): Promise<T> {
  const response = await fetch('/me/indicator-sets', {
    signal,
    cache: 'no-store',
    ...(body && { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
const storage: SetStorage = {
  load: ({ signal }) => ask(signal),
  save: (change, { signal }) => ask(signal, JSON.stringify(change)),
};
export const studies = indicators({ available: [ema], sets: indicatorSets({ storage }) });
```

- `load` answers with the row `{ id: 'sets', rev, at, value }`. A trader without one has `rev: 0`, `at: 0` and `value: { version: 1, sets: [], defaultId: null }`.
- `save` gets `{ id: 'sets', basedOn, value }`. In one transaction: if `basedOn` is the `rev` that you have, store `value` with `rev + 1` and the time, and answer with the new row. If not, store nothing and answer with the row that is there. The change is made again on that one, so two devices never overwrite each other.
- Take the trader from your session, never from the request.
- `{ refused: { text: 'At most 20 sets' } }` is an answer too: the trader reads the text, also when the list is closed by then. What throws or takes longer than 15 seconds is "The server did not answer", and what was typed stays.
- `watch(changed)` is optional: call `changed` when another device has saved something. The sets are loaded again also when somebody opens the list or comes back to the page.

## The ones that come with it

|                              | Inputs and defaults                                                                                         | Where                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `sma`                        | `length` 20, `color`, `width`                                                                               | A line in the main pane                                           |
| `ema`                        | `length` 20, `color`, `width`                                                                               | A line in the main pane                                           |
| `rsi`                        | `length` 14, `color`, `width`                                                                               | Its own pane from 0 to 100, with lines at 30 and 70               |
| `macd`                       | `fast` 12, `slow` 26, `signal` 9, `macdColor`, `macdWidth`, `signalColor`, `signalWidth`                    | Its own pane, columns and two lines                               |
| `wma`, `hma`, `dema`, `tema` | `length` 20, `color`, `width`                                                                               | A line in the main pane                                           |
| `bollingerBands`             | `length` 20, `deviations` 2, `middleColor`, `bandColor`, `fillColor`, `opacity` 10, `width`                 | Three lines in the main pane, and the area between the outer ones |
| `keltnerChannels`            | `length` 20, `multiplier` 2, `atrLength` 10, and the look of `bollingerBands`                               | The same                                                          |
| `donchianChannels`           | `length` 20, and the look of `bollingerBands`                                                               | The same                                                          |
| `supertrend`                 | `length` 10, `multiplier` 3, `upColor`, `downColor`, `width`                                                | A line in two colors in the main pane                             |
| `parabolicSar`               | `step` 0.02, `most` 0.2, `color`, `size`                                                                    | Points in the main pane                                           |
| `ichimoku`                   | `conversion` 9, `base` 26, `span` 52, `shift` 26, a color for each of the five lines, `opacity` 10, `width` | Five lines in the main pane, and the cloud                        |
| `vwap`                       | `color`, `width`                                                                                            | A line in the main pane                                           |
| `atr`                        | `length` 14, `color`, `width`                                                                               | Its own pane                                                      |
| `stochastic`                 | `length` 14, `smoothing` 3, `signal` 3, `kColor`, `kWidth`, `dColor`, `dWidth`                              | Its own pane from 0 to 100, with lines at 20 and 80               |
| `adx`                        | `length` 14, `smoothing` 14, `adxColor`, `plusColor`, `minusColor`, `width`                                 | Its own pane with ADX, +DI and -DI                                |
| `cci`                        | `length` 20, `color`, `width`                                                                               | Its own pane, with lines at -100 and 100                          |
| `williamsR`                  | `length` 14, `color`, `width`                                                                               | Its own pane from -100 to 0, with lines at -80 and -20            |
| `obv`                        | `color`, `width`                                                                                            | Its own pane                                                      |
| `mfi`                        | `length` 14, `color`, `width`                                                                               | Its own pane from 0 to 100, with lines at 20 and 80               |

Averages, all lines in the main pane:

|                | Inputs                                                 |
| -------------- | ------------------------------------------------------ |
| `smma`         | `length` 7, `color`, `width`                           |
| `lsma`         | `length` 25, `color`, `width`                          |
| `vwma`         | `length` 20, `color`, `width`                          |
| `kama`         | `length` 10, `fast` 2, `slow` 30, `color`, `width`     |
| `alma`         | `length` 9, `offset` 0.85, `sigma` 6, `color`, `width` |
| `averagePrice` | `source` `'median'`, `color`, `width`                  |

Trend:

|                          | Inputs                                                                                                                     | Where                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `pivotPoints`            | `pivotColor`, `resistanceColor`, `supportColor`, `size`                                                                    | Seven rows of points in the main pane                     |
| `zigzag`                 | `deviation` 5 (%), `color`, `lastColor`, `width`                                                                           | A line in the main pane, whose last part can still change |
| `alligator`              | `jaw` 13, `jawShift` 8, `teeth` 8, `teethShift` 5, `lips` 5, `lipsShift` 3, `jawColor`, `teethColor`, `lipsColor`, `width` | Three lines in the main pane, drawn ahead                 |
| `chandelierExit`         | `length` 22, `multiplier` 3, `longColor`, `shortColor`, `width`                                                            | Two lines in the main pane                                |
| `fractals`               | `length` 2, `highColor`, `lowColor`                                                                                        | Marks in the main pane                                    |
| `aroon`                  | `length` 25, `upColor`, `downColor`, `width`                                                                               | Its own pane from 0 to 100, with lines at 30 and 70       |
| `aroonOscillator`        | `length` 25, `color`, `width`                                                                                              | Its own pane from -100 to 100, with a line at 0           |
| `vortex`                 | `length` 14, `plusColor`, `minusColor`, `width`                                                                            | Its own pane, with a line at 1                            |
| `bullPower`, `bearPower` | `length` 13                                                                                                                | Columns in a pane for each                                |

Volatility:

|                        | Inputs                                                       | Where                                                                                  |
| ---------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `envelopes`            | `length` 20, `percent` 2.5, and the look of `bollingerBands` | Three lines in the main pane, and the area between the outer ones                      |
| `percentB`             | `length` 20, `deviations` 2, `color`, `width`                | Its own pane, with lines at 0 and 1                                                    |
| `bandwidth`            | `length` 20, `deviations` 2, `color`, `width`                | Its own pane                                                                           |
| `standardDeviation`    | `length` 20, `color`, `width`                                | Its own pane                                                                           |
| `historicalVolatility` | `length` 20, `days` 252, `color`, `width`                    | Its own pane                                                                           |
| `choppiness`           | `length` 14, `color`, `width`                                | Its own pane from 0 to 100, with lines at 38.2 and 61.8                                |
| `massIndex`            | `smoothing` 9, `length` 25, `color`, `width`                 | Its own pane, with lines at 26.5 and 27                                                |
| `ulcerIndex`           | `length` 14, `color`, `width`                                | Its own pane                                                                           |
| `correlation(symbols)` | `symbol`, `length` 20, `color`, `width`                      | Its own pane, with lines at 1, 0 and -1. See [below](#correlation-with-another-symbol) |

Momentum, each in its own pane:

|                      | Inputs                                                                                                            | Where                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `stochasticRsi`      | `rsiLength` 14, `length` 14, `smoothing` 3, `signal` 3, `kColor`, `dColor`, `width`                               | From 0 to 100, with lines at 20 and 80     |
| `momentum`           | `length` 10, `color`, `width`                                                                                     | A line at 0                                |
| `roc`                | `length` 9, `color`, `width`                                                                                      | A line at 0                                |
| `trix`               | `length` 15, `signal` 9, `color`, `signalColor`, `width`                                                          | A line at 0                                |
| `awesomeOscillator`  | `fast` 5, `slow` 34, `upColor`, `downColor`                                                                       | Columns                                    |
| `ppo`                | `fast` 12, `slow` 26, `signal` 9, `color`, `signalColor`, `width`                                                 | Columns and two lines                      |
| `trueStrength`       | `long` 25, `short` 13, `signal` 13, `color`, `signalColor`, `width`                                               | A line at 0                                |
| `ultimateOscillator` | `short` 7, `middle` 14, `long` 28, `color`, `width`                                                               | From 0 to 100, with lines at 30 and 70     |
| `detrendedPrice`     | `length` 20, `color`, `width`                                                                                     | A line at 0                                |
| `chandeMomentum`     | `length` 9, `color`, `width`                                                                                      | From -100 to 100, with lines at -50 and 50 |
| `connorsRsi`         | `length` 3, `streak` 2, `rank` 100, `color`, `width`                                                              | From 0 to 100, with lines at 10 and 90     |
| `coppock`            | `long` 14, `short` 11, `length` 10, `color`, `width`                                                              | A line at 0                                |
| `kst`                | `rate1` to `rate4` 10, 15, 20, 30, `mean1` to `mean4` 10, 10, 10, 15, `signal` 9, `color`, `signalColor`, `width` | A line at 0                                |
| `fisherTransform`    | `length` 9, `color`, `triggerColor`, `width`                                                                      | A line at 0                                |
| `balanceOfPower`     | `length` 14, `color`, `width`                                                                                     | A line at 0                                |

Volume, each in its own pane:

|                            | Inputs                                         | Where                 |
| -------------------------- | ---------------------------------------------- | --------------------- |
| `accumulationDistribution` | `color`, `width`                               |                       |
| `chaikinMoneyFlow`         | `length` 20, `color`, `width`                  | A line at 0           |
| `chaikinOscillator`        | `fast` 3, `slow` 10, `color`, `width`          | A line at 0           |
| `forceIndex`               | `length` 13, `color`, `width`                  | A line at 0           |
| `easeOfMovement`           | `length` 14, `divisor` 10000, `color`, `width` | A line at 0           |
| `volumeOscillator`         | as `ppo`                                       | Columns and two lines |
| `priceVolumeTrend`         | `color`, `width`                               |                       |

Your page contains only those that you import. For all of them but the
[correlation](#correlation-with-another-symbol) write `available: builtIn`, or `[...builtIn, yours]`, also from `@candlespan/indicators`:
together they are 12 kB more (gzip) than one alone. The menu has a heading for each
group, and with more than ten indicators a field to search in.
It finds the name, what the name stands for, the heading and other names that
traders use, in English and in the language of the chart: "DMI" finds the ADX. The one
with just the name that was typed comes first.

### How they are calculated

|                            | Formula and smoothing                                                                                                                                                                                                                             | From                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `sma`                      | The mean of the last closes.                                                                                                                                                                                                                      |                                                                                       |
| `ema`                      | Each close counts 2 / (length + 1). It starts with the mean of its first closes.                                                                                                                                                                  |                                                                                       |
| `wma`                      | The newest close counts `length` times, the one before once less, the oldest one once.                                                                                                                                                            |                                                                                       |
| `hma`                      | WMA(2 × WMA(length / 2) − WMA(length)) over √length bars, both rounded down.                                                                                                                                                                      | Alan Hull, [Hull Moving Average](https://alanhull.com/hull-moving-average)            |
| `dema`, `tema`             | 2 × E1 − E2, and 3 × E1 − 3 × E2 + E3. E1 is the EMA of the closes, E2 the EMA of E1, E3 that of E2.                                                                                                                                              | Patrick Mulloy, Technical Analysis of Stocks & Commodities, 1994                      |
| `rsi`                      | 100 × average gain / (average gain + average loss), with Wilder's smoothing. 50 without any move.                                                                                                                                                 | J. Welles Wilder, New Concepts in Technical Trading Systems, 1978                     |
| `atr`                      | The average of the true range, with Wilder's smoothing: the mean of the first bars, then each new one counts 1 / length. The very first bar has only its high less its low.                                                                       | The same book                                                                         |
| `macd`                     | EMA(fast) − EMA(slow), and the EMA of that as its signal.                                                                                                                                                                                         | Gerald Appel                                                                          |
| `bollingerBands`           | SMA ± `deviations` × the standard deviation of the same closes, divided by `length` and not by one less.                                                                                                                                          | John Bollinger, [Bollinger Bands](https://www.bollingerbands.com/bollinger-bands)     |
| `keltnerChannels`          | EMA(`length`) ± `multiplier` × ATR(`atrLength`). Keltner himself took means of the typical price and of the range.                                                                                                                                | Chester Keltner, How to Make Money in Commodities, 1960, in the form of Linda Raschke |
| `donchianChannels`         | The highest high and the lowest low of `length` bars, the newest one too, and the middle between them.                                                                                                                                            | Richard Donchian                                                                      |
| `supertrend`               | (high + low) / 2 ± `multiplier` × ATR(`length`). Each band moves only towards the price until a close has broken it, and such a close changes the side.                                                                                           | Olivier Seban                                                                         |
| `parabolicSar`             | SAR + factor × (extreme − SAR), never inside of the last two bars. The factor grows by `step` with each new extreme, up to `most`. At first it follows the first two closes.                                                                      | Wilder, the same book                                                                 |
| `ichimoku`                 | Middles of the highest and lowest price of 9, 26 and 52 bars. Span A is the mean of the first two. Both spans are drawn `shift` bars later, and the close as many earlier.                                                                        | Goichi Hosoda                                                                         |
| `vwap`                     | The sum of (high + low + close) / 3 × volume, by the sum of the volume, since the trading day opened. No value while nothing was traded.                                                                                                          |                                                                                       |
| `obv`                      | The volume added when the close is higher than the one before, and taken off when it is lower.                                                                                                                                                    | Joseph Granville, 1963                                                                |
| `mfi`                      | 100 × money at rising typical prices / money at rising and falling ones, where money is the typical price × volume. 50 without any move, and where nothing was traded.                                                                            | Gene Quong and Avrum Soudack, 1989                                                    |
| `adx`                      | +DI and −DI are the smoothed moves up and down by the smoothed true range. ADX is the average of 100 × their distance / their sum. All with Wilder's smoothing.                                                                                   | Wilder, the same book                                                                 |
| `cci`                      | (typical price − its mean) / (0.015 × its mean distance from that mean).                                                                                                                                                                          | Donald Lambert, Commodities, 1980                                                     |
| `williamsR`                | −100 × (highest high − close) / (highest high − lowest low). −50 where the price has not moved at all.                                                                                                                                            | Larry Williams                                                                        |
| `stochastic`               | %K is 100 × (close − lowest low) / (highest high − lowest low), then its mean over `smoothing` bars. %D is the mean of %K over `signal` bars. 50 where the price has not moved at all.                                                            | George Lane                                                                           |
| `smma`                     | The mean of the first closes, and then each new one counts 1 / length: Wilder's smoothing.                                                                                                                                                        | Wilder, the same book                                                                 |
| `lsma`                     | Where the straight line of least squares through the last closes ends, which is 3 × WMA − 2 × SMA.                                                                                                                                                |                                                                                       |
| `vwma`                     | The sum of close × volume by the sum of the volume. No value where nothing was traded.                                                                                                                                                            |                                                                                       |
| `kama`                     | Goes (E × (2 / (fast + 1) − 2 / (slow + 1)) + 2 / (slow + 1))² of the way to each new close. E is the move over `length` bars by the sum of the moves in them. It starts with a close.                                                            | Perry Kaufman, Smarter Trading, 1995                                                  |
| `alma`                     | The closes with the weights exp(−(i − m)² / (2 s²)), where m is `offset` × (length − 1) and s is length / `sigma`.                                                                                                                                | Arnaud Legoux and Dimitrios Kouzis-Loukas, 2009                                       |
| `averagePrice`             | One price of each bar: (high + low) / 2, with the close / 3, with the open too / 4.                                                                                                                                                               |                                                                                       |
| `pivotPoints`              | P = (high + low + close) / 3 of the period before. R1 = 2P − low, S1 = 2P − high, R2 and S2 = P ± (high − low), R3 = high + 2 (P − low), S3 = low − 2 (high − P). The period is a trading day, for daily bars a month and for longer ones a year. | The traders on the floor                                                              |
| `zigzag`                   | From a high to a low and back, whenever the price has come back by `deviation` percent. The last line goes to the furthest price since then and on to the newest close.                                                                           |                                                                                       |
| `alligator`                | Wilder's smoothing of (high + low) / 2, three times, each drawn some bars later.                                                                                                                                                                  | Bill Williams, New Trading Dimensions, 1998                                           |
| `fractals`                 | A high above, or a low below, those of the `length` bars on both sides. Bars that are equal make no fractal. Drawn at that bar, known only `length` bars later.                                                                                   | The same book                                                                         |
| `chandelierExit`           | Highest high − `multiplier` × ATR and lowest low + `multiplier` × ATR, all over `length` bars. Both are always shown.                                                                                                                             | Chuck LeBeau, in Alexander Elder, Come into My Trading Room, 2002                     |
| `aroon`, `aroonOscillator` | 100 × (length − bars since the highest high) / length, and the same for the lowest low, over length + 1 bars. If several are equal, the newest counts. The oscillator is the first less the second.                                               | Tushar Chande, 1995                                                                   |
| `vortex`                   | The sums of abs(high − low before) and of abs(low − high before), by the sum of the true range. 1 where the price has not moved at all.                                                                                                           | Etienne Botes and Douglas Siepman, 2010                                               |
| `bullPower`, `bearPower`   | High − EMA, and low − EMA.                                                                                                                                                                                                                        | Alexander Elder, Trading for a Living, 1993                                           |
| `envelopes`                | SMA ± `percent` percent of it.                                                                                                                                                                                                                    |                                                                                       |
| `percentB`, `bandwidth`    | (close − lower band) / (upper − lower), 0.5 where the price has not moved, and 100 × (upper − lower) / middle.                                                                                                                                    | John Bollinger                                                                        |
| `standardDeviation`        | That of the closes, divided by `length` as in `bollingerBands`.                                                                                                                                                                                   |                                                                                       |
| `historicalVolatility`     | The standard deviation of ln(close / close before), here divided by one less, × 100 × √bars of a year. A year has `days` trading days of the `hours` of the symbol, 52 weeks or 12 months. For a market that never closes set 365.                |                                                                                       |
| `choppiness`               | 100 × log(sum of the true range / (highest high − lowest low)) / log(length). 100 where the price has not moved at all.                                                                                                                           | E. W. Dreiss                                                                          |
| `massIndex`                | The sum over `length` bars of E1 / E2. E1 is the EMA of high − low, E2 the EMA of E1. It is `length` as long as no bar has had a range.                                                                                                           | Donald Dorsey, 1992                                                                   |
| `correlation`              | Pearson's coefficient of the closes of the chart and of the other symbol over the last `length` bars that both have. No value where one of the two has not moved.                                                                                 | Karl Pearson, 1895                                                                    |
| `ulcerIndex`               | The root of the mean of the squares of 100 × (close − highest close) / highest close.                                                                                                                                                             | Peter Martin, 1987                                                                    |
| `stochasticRsi`            | The formula of `stochastic` with the RSI as high, low and close.                                                                                                                                                                                  | Tushar Chande and Stanley Kroll, The New Technical Trader, 1994                       |
| `momentum`, `roc`          | close − close `length` bars before, and the same in percent of the older one.                                                                                                                                                                     |                                                                                       |
| `trix`                     | By how many percent the EMA of the EMA of the EMA has moved since the bar before, and the EMA of that.                                                                                                                                            | Jack Hutson, 1983                                                                     |
| `awesomeOscillator`        | SMA(`fast`) − SMA(`slow`) of (high + low) / 2. The color says whether it is above the column before.                                                                                                                                              | Bill Williams, the same book                                                          |
| `ppo`                      | 100 × (EMA(fast) − EMA(slow)) / EMA(slow), and the EMA of that as its signal.                                                                                                                                                                     | Gerald Appel                                                                          |
| `trueStrength`             | 100 × the EMA of the EMA of the moves, by that of their sizes.                                                                                                                                                                                    | William Blau, 1991                                                                    |
| `ultimateOscillator`       | 100 × (4 A + 2 B + C) / 7. Each is the sum of close − min(low, close before) by the sum of the true range, over the three lengths. 50 where the price has not moved at all.                                                                       | Larry Williams, 1985                                                                  |
| `detrendedPrice`           | The close length / 2 + 1 bars ago less the SMA of now. Not drawn back.                                                                                                                                                                            |                                                                                       |
| `chandeMomentum`           | 100 × (sum of the gains − sum of the losses) / sum of both.                                                                                                                                                                                       | Tushar Chande, the same book                                                          |
| `connorsRsi`               | The mean of RSI(`length`), of the RSI(`streak`) of how many bars in a row the close went one way, and of the share of the last `rank` moves in percent that were smaller than this one.                                                           | Larry Connors, 2012                                                                   |
| `coppock`                  | WMA(`length`) of ROC(`long`) + ROC(`short`).                                                                                                                                                                                                      | Edwin Coppock, 1962                                                                   |
| `kst`                      | The SMAs of four rates of change, once, twice, three and four times. Its signal is an SMA.                                                                                                                                                        | Martin Pring, 1992                                                                    |
| `fisherTransform`          | v = 0.66 × (place − 0.5) + 0.67 × v before, up to ±0.999, where place is that of (high + low) / 2 between its highest and lowest, 0.5 if it has not moved. Then ½ ln((1 + v) / (1 − v)) + ½ × the value before. The trigger is the value before.  | John Ehlers, 2002                                                                     |
| `balanceOfPower`           | SMA of (close − open) / (high − low).                                                                                                                                                                                                             | Igor Livshin, 2001                                                                    |
| `accumulationDistribution` | Adds volume × ((close − low) − (high − close)) / (high − low) of each bar.                                                                                                                                                                        | Marc Chaikin                                                                          |
| `chaikinMoneyFlow`         | The sum of what `accumulationDistribution` adds, by the sum of the volume.                                                                                                                                                                        | Marc Chaikin                                                                          |
| `chaikinOscillator`        | EMA(`fast`) − EMA(`slow`) of `accumulationDistribution`.                                                                                                                                                                                          | Marc Chaikin                                                                          |
| `forceIndex`               | EMA of (close − close before) × volume.                                                                                                                                                                                                           | Alexander Elder, Trading for a Living, 1993                                           |
| `easeOfMovement`           | SMA of the move of (high + low) / 2 × (high − low) × `divisor` / volume. The divisor only makes the numbers handy: take a larger one for a larger volume.                                                                                         | Richard Arms                                                                          |
| `volumeOscillator`         | The formula of `ppo` with the volume.                                                                                                                                                                                                             |                                                                                       |
| `priceVolumeTrend`         | Adds volume × (close − close before) / close before of each bar.                                                                                                                                                                                  |                                                                                       |

The day of `vwap` opens with the first session of the
[`hours`](datafeed.md) of the symbol, and goes on over a break and after the close
until the next trading day opens. Without `hours` it opens at midnight in the `timezone` of the
symbol. From `1D` on each bar has its own. It needs the volume: after a bar without
one there is no value until the next day, and if no bar has any, the row says that there is an error.

`supertrend`, `parabolicSar`, `kama` and `zigzag` remember more than a number of bars. While older
bars exist they have a gap where those could still change the value. The level of
`obv`, `accumulationDistribution` and `priceVolumeTrend` depends on the first bar that is loaded, and only their moves mean something.

A volume profile and a VWAP from a bar on that the trader picks are in [another module](volume-studies.md), and stand in the
same menu.

What is counted from the volume needs it, as `vwap` does. A bar without one is a
gap, and a sum goes on behind it. Where a formula divides by nothing, for example
in a bar whose high is its low, the value is 0 if the table says nothing else. A move in
percent from a price of 0 has no value.

A value that would still change when older bars load is not shown: its place in
the legend has a dash. An EMA or a MACD may still change by up to 0.01% of the
price, and an RSI by about 0.1 points. In a market that moves about 5% with every
bar, 0.03% of the price is possible, and much more with a length of 400 or 500.

### Correlation with another symbol

`correlation` needs to know which symbols a trader can pick, so it is a function, and `builtIn`
does not have it. The first one is the default:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { builtIn, correlation, indicators } from '@candlespan/indicators';

export function show(container: HTMLElement, datafeed: Datafeed) {
  const studies = indicators({
    available: [...builtIn, correlation(['SPX', 'NDX', 'BTCUSD'])], // names that your datafeed knows
    initial: [{ id: 'correlation', inputs: { symbol: 'NDX' } }],
  });
  return createChart(container, { symbol: 'DEMO', interval: '1D', datafeed, modules: [studies] });
}
```

At 1 both have moved alike, at -1 against each other, and around 0 there was no straight
connection. The other symbol comes from the datafeed of the chart, in its interval and with
live prices. Only bars that begin at the same time belong together, and weeks and months of the same
date. A bar that one of the two
does not have, as on a holiday, has no value, and the next one counts one bar farther back. The
row says when the other symbol loads, is not live or cannot be loaded, and when the two never have a bar
at the same time, as with hours that begin at 9:30 and at 9:00. If you use it, your page has
7 kB more (gzip), or less if it compares symbols already.

## Write an indicator

An indicator is a pure function from bars to numbers, and a description of what
to do with them. The chart draws it, and the trader gets the settings form,
without any code of yours for that:

```ts
import { defineIndicator } from '@candlespan/indicators';

/** How far the price has moved in the last bars. */
export const change = defineIndicator({
  id: 'change', // stored in saved lists, so never change it
  name: 'Change',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 10, min: 1, max: 500 },
    color: { type: 'color', label: 'Color', default: '#3b82f6' },
  },
  warmup: ({ length }) => length, // bars before the first right value
  pane: 'own', // or 'main'
  plots: { value: { type: 'line', color: 'color' } }, // the input with the color
  calculate: (bars, { length }) => ({
    value: bars.map((bar, i) => (i < length ? NaN : bar.close - bars[i - length]!.close)),
  }),
});
```

Put it into `available` next to the others. `defineIndicator` throws for a
definition that cannot work.

| Field                            |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                             | Stored in the saved lists of your users. Never change it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `name`                           | In the menu and in the legend, where the values of all number inputs follow it, except widths: `EMA 20`. In English: a [language](theme-and-language.md) translates it, and the labels and reasons below too, if its `texts` have them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `description`                    | Optional. What the name stands for, below it in the menu: `Exponential moving average`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `keywords`                       | Optional. Other words that the search in the menu finds it by, such as `['MA', 'mean']`. Nobody sees them. A language can translate each of them, and then both are found.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `icon`                           | Optional. Beside its name in the menu: the path data of an SVG of 24 by 24, drawn as a line.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `group`                          | Optional. The heading that it stands under in the menu. The groups stand in the order of `available`, and what has no group comes first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `inputs`                         | The settings. Every input has a `type`, a `label` and a `default`. `'integer'` and `'number'` can have `min` and `max`. `'color'` is written like `#3b82f6`. `'switch'` is `true` or `false`. `'choice'` has `options`, words that are saved and so must never change, and can have `labels` with what the form shows for them. `'source'` is the name of a price: `'open'`, `'high'`, `'low'`, `'close'`, `'median'`, `'typical'` or `'mean'`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `validate(inputs)`               | Optional, for a rule between inputs. Returns what is wrong, or `null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `read(saved)`                    | Optional, for an input that has another name in your next version: `(saved) => ({ ...saved, length: saved.period ?? saved.length })`. It gets the inputs of a saved list, whichever version has saved them, also this one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `warmup(inputs, about)`          | How many bars have to come before a bar until its value is right. The chart loads that many, and shows no value before it has them. While a plot has no value at the newest bar, it loads older bars, up to ten times as many. Only where history really begins, values start as soon as `calculate` gives them. With 0 the chart lets none of its bars go above [`view.maxBars`](options.md#look-and-input), because the value may be a sum from the first one on.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `pane`                           | `'main'` draws over the candles, `'own'` in a pane below them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `plots`                          | What is drawn. `{ type: 'line', color, width }` names the inputs with its color and its width. Without `width` it is 1.5 px wide. `{ type: 'points', color, width }` is a dot for each value, 4 px across without `width`. `ahead: 26` or `back: 26` draws a line or points so many bars later or earlier, 1 to 500, also as the name of an integer input that stays in there. With `scales: false` a line or points make no room for themselves on the axis, for levels that can lie far from the price. `{ type: 'columns' }` goes from the zero line, in the up and down colors of the theme, or in the one that `color` names. `{ type: 'mark', color, place: 'above' }` is an arrow at each bar that has a text, with the text behind it, up to 40 letters, and up to 100,000 different texts for one indicator. With `place: 'below'` it stands under the bar. A mark that you know only some bars later, such as a high, can have `back` too, and the legend then says that it was drawn later. At a bar that has not closed the arrow is hollow and the legend says "not confirmed yet", because the next price can take it away. |
| `fills`                          | Optional. Areas between two plots, under the candles: `[{ between: ['upper', 'lower'], color: 'fill' }]`. `color` names a color input. `below` names another one for where the first plot is below the second. `opacity` names a number input in percent, without it the area has 10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `range`, `levels`, `decimals`    | Optional, only for an own pane. A fixed axis such as `{ min: 0, max: 100 }`, dashed lines at these values, and how many decimals its numbers have. By default the axis fits what is visible, with two decimals more than a price.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `calculate(bars, inputs, about)` | One number per bar for every plot, `NaN` for none, and for a mark a text or `null`. With `{ values, colors }` in place of the list a bar can have a color of its own: the name of a color input, or `null` for the color of the plot. It runs over all bars after every new price, so keep it fast. Most of ours calculate only the newest bars then: [how much that is](performance.md). A list of another length is an error, because the line would be shifted. `about` has the `symbol`, the `interval` and `complete`, which is `false` while older bars exist that are not loaded. You need `complete` only if your values can depend on them for longer than `warmup`. `barsOf` gives you the [bars of another symbol](#bars-of-another-symbol).                                                                                                                                                                                                                                                                                                                                                                                   |

**Choose `warmup` for what the formula remembers, not for where it starts.** An
average of the last 20 closes needs 19 bars before it. An EMA of 20 has a first
value just as early, but that one still depends on where the loaded bars happen
to begin, and it would change while older bars load. The built-in EMA therefore
waits for 8 lengths.

### Averages and windows

What our own indicators calculate with is in `@candlespan/indicators/math`, so yours give the
same numbers to the last digit. The functions know no chart, so they also run on
your server:

```ts
import { defineIndicator } from '@candlespan/indicators';
import { deviation, pricesOf, simpleAverage } from '@candlespan/indicators/math';

/** How many standard deviations the price is away from its average. */
export const distance = defineIndicator({
  id: 'acme/distance',
  name: 'Distance',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 2, max: 500 },
    price: { type: 'source', label: 'Price', default: 'close' },
    color: { type: 'color', label: 'Color', default: '#3b82f6' },
  },
  warmup: ({ length }) => length - 1,
  pane: 'own',
  plots: { distance: { type: 'line', color: 'color' } },
  calculate(bars, { length, price }) {
    const prices = pricesOf(bars, price);
    const means = simpleAverage(prices, length);
    const spread = deviation(prices, length, means);
    return { distance: prices.map((each, i) => (each - means[i]!) / spread[i]!) };
  },
});
```

Each takes a list of numbers and gives one number for each of them, `NaN` where there
is none yet. `length` is a whole number from 1 on.

|                                                    |                                                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `simpleAverage(values, length)`, `weightedAverage` | The averages of `sma` and `wma`.                                                                                                         |
| `exponentialAverage(values, length, from?)`        | That of `ema`. It never forgets a `NaN`: give `from`, the place where the values begin, or use `averageKnown`.                           |
| `wilderAverage(values, length)`                    | The smoothing of `atr` and `adx`. Nor does this one forget a `NaN`.                                                                      |
| `averageKnown(values, average)`                    | An average of values that have gaps or begin late, such as a signal line: `averageKnown(line, (known) => exponentialAverage(known, 9))`. |
| `highest(values, length)`, `lowest`                | The largest and the smallest of the last values.                                                                                         |
| `deviation(values, length, means)`                 | The standard deviation of the last values. `means` is their `simpleAverage`.                                                             |
| `relativeStrength(values, length, complete)`       | That of `rsi`. `complete` is in the `about` of `calculate`.                                                                              |
| `trueRange(bars)`                                  | How far the price went since the close before.                                                                                           |
| `pricesOf(bars, name)`                             | One price of each bar, by the value of an input of the type `'source'`.                                                                  |

### Bars of another symbol

`about.barsOf` gives an indicator of yours the bars of another symbol, one for each bar of the
chart that begins at the same time. It is `null` where the other symbol has none:

```ts
import { otherSymbols } from '@candlespan/core/other-symbols';
import { defineIndicator } from '@candlespan/indicators';

/** The price of the chart in units of an index. */
export const ratio = defineIndicator({
  id: 'acme/ratio',
  name: 'Ratio',
  inputs: {
    index: { type: 'choice', label: 'Index', options: ['SPX', 'NDX'], default: 'SPX' },
    color: { type: 'color', label: 'Color', default: '#3b82f6' },
  },
  warmup: () => 0,
  pane: 'own',
  plots: { ratio: { type: 'line', color: 'color' } },
  calculate(bars, { index }, { barsOf }) {
    const others = barsOf?.(otherSymbols, index) ?? [];
    return { ratio: bars.map(({ close }, i) => close / (others[i]?.close ?? NaN)) };
  },
});
```

The chart loads what `calculate` asks for, and lets it go when it no longer does. Until the bars are there all are `null`,
and `calculate` runs again with each price of the other symbol. The legend writes its name behind
the title, and what is wrong with it. The symbol of the chart itself is not loaded again: you get its own bars. On a chart `calculate` always has `barsOf`. It is optional so that a test of
yours need not have it, and [`run`](#a-study-from-your-own-server) has none: your server knows the prices.

- **Each indicator has a subscription of its own** for each symbol that it asks for. Two indicators with SPX and a comparison with it are three subscriptions to SPX, beside that of the chart. A datafeed that opens a connection for each should share it.
- **All prices come from the datafeed of the chart.** If your page changes the symbol and the datafeed together, the same name can be another company there. Then all bars are `null`, the row says that the prices are not from the data source of the chart, and its button loads them from the new one. It is the same for one that was compared with itself: on the same datafeed `AAPL` stays `AAPL` when the chart goes to `MSFT`, and is loaded beside it.
- Say `closed: true` in your [datafeed](datafeed.md) for the other symbol too. Without it a value counts as closed only when that symbol has its next bar, or two bars later.

### More about the warmup

For one that starts again with each day of the exchange:

- `about.symbol.timezone` says where its day begins.
- Let `warmup` return the bars of the longest day, 1440 for `about.interval` `1m`, and give `NaN` for the first day while `about.complete` is `false`: it may have begun before the oldest bar.

If there can be no value at all, for example without a volume, throw an `Error`.
With only `NaN` the chart loads up to ten times `warmup` older bars to find one. If
there is still none for any bar, `onError` gets one `module-error` that says so.

An indicator that throws does not take the others with it: its row in the legend
says so, `onError` gets a `module-error` with the reason, and it is tried again
with the next bars or settings.

If you need more than lines, points, columns and the areas between lines, keep
the indicator for its menu, form and saved list, and write a
[module](modules.md#draw) that draws the rest. What is on the chart, with its
inputs, is in `chart.modules.indicators?.active` of your page, so give your module a
function that reads it.

## Your own indicators in the list

An indicator of yours stands in the menu beside ours, and a trader adds,
configures and saves it in the same way. `group` gives yours a heading, `icon` a
sign, and `keywords` are words that the search finds them by:

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { defineIndicator, ema, indicators, sma } from '@candlespan/indicators';

const trend = defineIndicator({
  id: 'acme/trend', // with your name in it, no later one of ours can have the same
  name: 'Trend strength',
  description: 'How one-sided the last bars were',
  group: 'Acme',
  icon: 'M3 17l6-6 4 4 8-8',
  keywords: ['momentum', 'power'],
  inputs: {
    length: { type: 'integer', label: 'Length', default: 20, min: 1, max: 500 },
    color: { type: 'color', label: 'Color', default: '#8a6fe8' },
  },
  warmup: ({ length }) => length,
  pane: 'own',
  plots: { trend: { type: 'line', color: 'color' } },
  calculate: (bars, { length }) => ({ trend: bars.map(({ close }, i) => close - (bars[i - length]?.close ?? NaN)) }),
});

export function show(container: HTMLElement, datafeed: Datafeed, mayUseTrend: boolean) {
  const studies = indicators({
    available: [trend, sma, ema],
    denied: mayUseTrend ? {} : { 'acme/trend': 'Not for your account' },
    onDenied: (id) => location.assign(`/help?about=${encodeURIComponent(id)}`),
  });
  return createChart(container, { symbol: 'DEMO', interval: '1m', datafeed, modules: [studies] });
}
```

The groups stand in the order of `available`, so with `trend` first yours is the
first one. A field that a definition does not have throws, so a typo such as `keyword` is
found at the start. Give an icon to all of a group or to none, so that their names
begin at one place.

### Lock some for a customer

Leave an indicator in `available` and put its id into `denied`, with the reason that a trader
reads. The menu shows it with a lock, and nobody can add it, `add` in your code
neither. `onDenied` hears of the press, for example to open a page that explains it.
Without `onDenied` it cannot be pressed.

One that a trader has saved keeps its place in the list and is not calculated: its row has the
name and the reason. After `update({ denied: {} })` it is back with the inputs it had.
A [language](theme-and-language.md) translates the reason if its `texts` have it.

`denied` runs in the browser, so it is a sign and no protection. If the numbers
themselves are worth money, calculate them [on your server](#a-study-from-your-own-server),
and refuse them there.

## A study from your own server

Give an indicator `run` in place of `calculate`, and its values may come later:

```ts
import { defineIndicator } from '@candlespan/indicators';

/** Bought minus sold, which only your server knows. */
export const flow = defineIndicator({
  id: 'flow',
  name: 'Order flow',
  inputs: {
    length: { type: 'integer', label: 'Length', default: 14, min: 1, max: 500 },
    color: { type: 'color', label: 'Color', default: '#3b82f6' },
  },
  pane: 'own',
  plots: { value: { type: 'line', color: 'color' } },
  async run({ bars, inputs, symbol, interval }, signal) {
    const about = { symbol: symbol.id, interval, length: inputs.length, from: bars[0]!.time, to: bars.at(-1)!.time };
    const response = await fetch('/api/order-flow', { method: 'POST', body: JSON.stringify(about), signal });
    if (!response.ok) throw new Error(`The order flow answered with ${response.status}`);
    // The server sends [time, value] pairs. It may lack some of the bars.
    const byTime = new Map((await response.json()) as [number, number][]);
    return { type: 'values', values: { value: bars.map(({ time }) => byTime.get(time) ?? null) }, warmup: 0 };
  },
});
```

Put it into `available` like any other one. `validate`, `read` and the other fields
are those of the table above, only `warmup` comes with the answer. `inputs` has no
colors, because they change no number. `run` is called once per closed bar, and
with `runs: 'price'` also when the price moves, as soon as the call before has
ended. What your server sends is shown to traders as your numbers: the chart cannot
know whether they are right.

### What a trader sees meanwhile

|                                                | In the row                                                                | The line                        |
| ---------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------- |
| The first call is running                      | "calculating"                                                             | none                            |
| Once per closed bar                            | the number, and "at the last close"                                       | ends at the last closed bar     |
| A new price, and the answer is late            | the number, paler after 250 ms, a dash after one second (`lag` sets less) | stays at the closed bars        |
| Other settings, another symbol                 | "calculating"                                                             | none, never the old one         |
| `run` has failed, or has not answered for 60 s | "gave no usable answer" and "Try again"                                   | none, until a call has answered |

After a failure the chart tries again by itself, after about 2, 10 and 60 seconds and
with each closed bar. `onError` hears of it as a `module-error`.

### What often goes wrong

- **`JSON.stringify` makes an object of a `Float64Array`.** Send a plain list.
- **A list that is shorter than the bars** is an error, because the line would be
  shifted. If your server lacks bars, put `null` there, found by the time of the bar
  as above and never by its place. If no bar has a value at all, most often because the times are in
  seconds, `onError` says so once.
- **`Infinity` and `NaN` do not exist in JSON.** Use `null` for "no value".
- **Pass the `signal` on.** Without it a call goes on that nobody waits for any more.
- **Say `closed: true`** in your [datafeed](datafeed.md) when a bar is complete.
  Without it the last bar of a session counts as open until the next session begins.

### What it costs your server

When a bar closes, every open chart asks in the same second, once per row, and again
for older bars and for each change in the settings. So answer from a cache, by
symbol, interval, settings and the time of the last bar.

`known` in the request says of how many of the first bars the page still has the
values. You can leave those out and send `from: known` with the rest. Your server need
not read the prices in `bars` if it has the same ones, but a value always belongs to
a bar that the page has sent, also if your server knows a newer one.

### Say why there are no values

An error that you throw is a fault of yours, and the trader reads only that there was
no answer. If there is a reason, say it:

| Answer                                                                               | When it is asked again                         |
| ------------------------------------------------------------------------------------ | ---------------------------------------------- |
| `{ type: 'problem', problem: { text: 'Not for this market' }, again: 'change' }`     | With another symbol, interval or setting       |
| `{ type: 'problem', problem: { text: 'No trades yet today' }, again: 'bars' }`       | With the next bar                              |
| `{ type: 'problem', problem: { text: 'Your plan has 5 of these' }, again: 'press' }` | When the trader presses "Start again"          |
| `{ type: 'more', bars: 5000 }`                                                       | When so many bars are loaded, or all there are |

A [language](theme-and-language.md) translates these texts if its `texts` have them.
