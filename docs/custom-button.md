# A button of yours

```ts
import { createChart, type Datafeed } from '@candlespan/core';
import { customButton } from '@candlespan/core/custom-button';

export function show(container: HTMLElement, datafeed: Datafeed, deposit: () => void) {
  const chart = createChart(container, {
    symbol: 'DEMO',
    interval: '1m',
    datafeed,
    modules: [
      customButton({
        name: 'share',
        label: 'Share',
        icon: 'M12 15V4M8 7l4-4 4 4M5 12v8h14v-8',
        iconOnly: true,
        onPress: share,
      }),
      customButton({ name: 'deposit', label: 'Deposit', look: 'primary', onPress: deposit }),
    ],
  });
  chart.modules.share?.focus();
  return chart;
}

const share = async ({ state }: { state: { symbol: string } }, signal: AbortSignal) => {
  await fetch('/share', { method: 'POST', body: state.symbol, signal });
};
```

It stands at the right end of the row above the chart, and in the dock below a chart
that is narrower than 640 pixels. Several buttons are several modules, each with a
name of its own, and they stand in the order of the list.

| Option     | Default   |                                                                                                                          |
| ---------- | --------- | ------------------------------------------------------------------------------------------------------------------------ |
| `name`     |           | The key of its API: `chart.modules.deposit`.                                                                             |
| `label`    |           | The text on it. It is translated if the [language](theme-and-language.md) of the chart has it.                           |
| `onPress`  |           | `(chart, signal) => void`, or a promise.                                                                                 |
| `icon`     | none      | The `d` of an SVG path, drawn with lines in a square of 24.                                                              |
| `iconOnly` | `false`   | Shows only the icon. The label is still its name for screen readers and under the mouse.                                 |
| `place`    | `'end'`   | `'top'` is the left part of the row, which has no dock. Or [an element of your page](using-modules.md#in-your-own-page). |
| `look`     | `'quiet'` | `'primary'` has the colors `primary` and `primaryForeground` of the theme. Use it for one button at most.                |
| `disabled` | `false`   | It can still get the focus, but not be pressed.                                                                          |
| `pressed`  | none      | Makes it a switch: `true` is on, `false` is off.                                                                         |

`onPress` gets the chart with `state`, `update` and `text`, and a `signal` that
aborts when the button or the chart goes.

- **A press does not count twice.** While a promise of `onPress` has not ended, the button is busy and cannot be pressed. A held Enter presses it once.
- What `onPress` throws goes to `onError`, and the button can be pressed again. After the signal has aborted nothing is reported.
- `chart.modules.deposit.update({ disabled: true })` changes any option but the name. What you leave out stays, and `undefined` is the default again. A switch does not turn itself: set `pressed` in `onPress`.
- `chart.modules.deposit.focus()` gives it the focus, for example when a dialog of yours closes.
- For a button that opens something at the chart there are [panels and dialogs](custom-panel-and-dialog.md), which bring their own.
