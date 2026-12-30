import { createChart } from '@candlespan/core';
import { customButton } from '@candlespan/core/custom-button';
import { navigation } from '@candlespan/toolbar/navigation';
import { datafeed } from '../made-up-days.ts';

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '1D',
  datafeed,
  modules: [
    // The button with the calendar, and the one in the plot that comes while the latest bar is out of it.
    navigation(),
    customButton({ name: 'split', label: 'Show the split', onPress: () => showSplit() }),
  ],
});

/** Your page can go to a date too, for example from a list of events. */
async function showSplit() {
  const isShown = await chart.modules.navigation?.goTo('2020-08-31');
  // False: the prices do not reach back so far, which the chart has said already, or the trader has moved the chart meanwhile.
  console.log(isShown ? 'The day of the split is in the picture' : 'The chart has stayed where it was');
}
