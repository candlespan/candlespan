# Navigation

Two ways through the time of a chart: a button that goes to a date, and one in the plot
that comes while the latest bar is out of it.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { navigation } from '@candlespan/toolbar/navigation';

export async function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, { symbol: 'DEMO', interval: '1D', datafeed, modules: [navigation()] });
  const isShown = await chart.modules.navigation?.goTo('2024-03-12');
  if (!isShown) console.log('The prices do not reach back so far');
}
```

| Option     | Default |                                                                                             |
| ---------- | ------- | ------------------------------------------------------------------------------------------- |
| `controls` | `true`  | `false`: no button "Go to a date".                                                          |
| `place`    | `'end'` | Where that button stands, as for every module: `'top'`, `'end'` or an element of your page. |
| `latest`   | `true`  | `false`: no button back to the latest bar.                                                  |

| `chart.modules.navigation`          |                                                                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `goTo(day)`                         | Brings a day like `'2024-03-12'`, as the exchange counts it, or a time in Unix milliseconds into the plot. The promise is true once it is seen there. |
| `latest()`                          | Back to the latest bar, as the key `End`.                                                                                                             |
| `isOpen`, `open(button)`, `close()` | The calendar, [from a button of yours](using-modules.md#open-our-lists-from-your-own-button).                                                         |
| `update(options)`                   | Any of the options above. What you leave out stays as it is, and `undefined` is the default.                                                          |

- **Older bars** are loaded for it, up to 50 pages, and "Loading back to Mar 12, 2024" stands on the chart meanwhile. Where the prices do not reach back so far the chart says so. If the prices begin later, it shows the first bar.
- **A trader who moves the chart meanwhile** keeps the place, and so does one who chooses another symbol or interval. The promise is false then.
- While the `status` of the chart is `failed` the promise is false at once. The chart still goes to the day once it has prices.
- A day without a bar, such as a Sunday, goes to the next one. A line marks it for three seconds.
- The zoom stays as it is, unless the day is so far after the latest bar that the two do not fit: then the bars get narrower.

For a range from one date to another, and to hear what is in sight, there is
[`view`](view.md). A module of your own does the same with [`show`](modules.md).
