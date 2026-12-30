# A panel and a dialog of yours

Two modules that show something of your page at the chart, made with any framework or
with none. A panel stands beside the chart, a dialog lies over the page until it is
closed.

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { customDialog } from '@candlespan/core/custom-dialog';
import { customPanel, type Content } from '@candlespan/core/custom-panel';

const news: Content = (element, chart) => {
  const list = element.appendChild(document.createElement('p'));
  return chart.watch(({ symbol }) => (list.textContent = `News about ${symbol}`));
};

const deposit: Content = (element, { close }) => {
  const form = element.appendChild(document.createElement('form'));
  form.append(Object.assign(document.createElement('input'), { name: 'amount', inputMode: 'decimal' }));
  form.append(Object.assign(document.createElement('button'), { textContent: 'Pay in' }));
  form.onsubmit = (event) => {
    event.preventDefault();
    close();
  };
};

export function show(container: HTMLElement, datafeed: Datafeed) {
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [
      customPanel({ name: 'news', title: 'News', content: news }),
      customDialog({
        name: 'deposit',
        title: 'Deposit',
        button: { label: 'Deposit', look: 'primary' },
        content: deposit,
      }),
    ],
  });
  chart.modules.news?.open();
  return chart;
}
```

Several panels are several modules, each with a name of its own. The name is the key
of the API: `open()`, `close()`, `isOpen` and `update(changes)`.

## Options

| Option          | Default                 |                                                                                                                                                           |
| --------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`, `title` |                         | The title is translated if the [language](theme-and-language.md) of the chart has it.                                                                     |
| `content`       |                         | `(element, chart) => cleanup`, see below.                                                                                                                 |
| `button`        | a button with the title | What opens it: `label`, `icon`, `iconOnly`, `look`, `place` and `disabled` as in [a button of yours](custom-button.md). `false`: only your code opens it. |
| `place`         | `'side'`                | Only a panel: where it stands. Or [an element of your page](using-modules.md#in-your-own-page), and then that says how wide it is.                        |
| `width`         | 280, a dialog 360       | CSS pixels. Below a chart that is narrower than 640 pixels a panel has the whole width, and in such a window a dialog is a sheet at the lower edge.       |
| `keep`          | `false`                 | Closing only hides the content, so it is as it was when it opens again. An `iframe` in a panel loads again.                                               |
| `onOpenChange`  | none                    | `(open: boolean) => void`. A panel that goes with the chart or with its module tells nothing, so what you store is what the trader has chosen.            |
| `open`          | `false`                 | Only a panel: open from the start.                                                                                                                        |
| `beforeClose`   | none                    | Only a dialog: `() => boolean`, or a promise. `false` keeps it open, for example when something is typed that would be lost.                              |

`update` takes any of them but `name` and `open`. What you leave out stays, `undefined`
is the default again, and `button` is replaced as a whole.

## The content

`content` gets an empty element and fills it. What it returns cleans up. It is called
each time the panel or the dialog opens, and everything ends when that closes.

| `chart`                                     |                                                                                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state`                                     | Symbol, interval, theme, language and the others, as they are now.                                                                                                      |
| `watch(listener)`, `watchReadout(listener)` | Call the listener now and after every change, as `onChange` and [`onReadout`](options.md#what-the-chart-shows). They return their end, and end with the content anyway. |
| `update({ symbol, interval })`              | Changes the chart.                                                                                                                                                      |
| `text(english, values)`                     | In the language of the chart.                                                                                                                                           |
| `signal`                                    | Aborts when the content goes. For `fetch`, for example.                                                                                                                 |
| `onCleanup(cleanup)`                        | For what has to go even if `content` throws after it.                                                                                                                   |
| `close()`                                   |                                                                                                                                                                         |
| `fail(error)`                               | For an error that comes later: the content ends, `onError` hears of it, and the trader can try again.                                                                   |

- **The frame is ours, the content is yours.** Font and text color come from the chart, your style sheets count, and there is no shadow root. The colors of the chart are there as [custom properties](modules.md#a-popup-above-the-chart), such as `var(--candlespan-border)`.
- **An error in the content does not stop the chart.** If it throws, `onError` hears of it, the panel says "Could not be shown" with a button to try again, and the chart goes on.
- **A dialog is a `<dialog>` of the browser.** The page behind it takes no input, Tab stays in it, Escape closes it, and the focus goes back to where it was. Another dialog of the chart closes the first one, which is asked with `beforeClose`.
- **`beforeClose` is asked** for Escape, the ×, a press beside the dialog, the Back of Android, and `close()` of yours. It is asked once at a time, and if it throws the dialog stays. Until its promise resolves, another dialog of the chart opens over this one, so "Discard what you have typed?" can be a `customDialog` too. It is not asked when the chart or the module goes, or when your page hides the chart: then the dialog closes.
- **Nothing moves behind a dialog.** What is dragged in a chart, such as a drawing, is taken back before a dialog opens.
- **Menus and date pickers of a UI kit** often put their list into `document.body`. That lies behind an open dialog and takes no input. Give them an element inside of the content as their container.
- A dialog cannot open at a chart that is hidden, because nobody could see and close it. `onError` hears of that.

## With a framework

The content is one function, so every framework fits:

- **React:** `useChartContent` and `useChartState`, see [Put a React component into a panel or a dialog](react.md#put-a-react-component-into-a-panel-or-a-dialog).
- **Vue:** `useChartContent` and `useChartState`, see [Put a Vue component into a panel or a dialog](vue.md#put-a-vue-component-into-a-panel-or-a-dialog).
- **Svelte:** `chartContent` and `chartState`, see [Put a Svelte component into a panel or a dialog](svelte.md#put-a-svelte-component-into-a-panel-or-a-dialog).
- **Angular:** `chartContent` and `chartState`, see [Put an Angular component into a panel or a dialog](angular.md#put-an-angular-component-into-a-panel-or-a-dialog).
