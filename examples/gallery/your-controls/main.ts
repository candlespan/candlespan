import { createChart } from '@candlespan/core';
import { customButton } from '@candlespan/core/custom-button';
import { customDialog } from '@candlespan/core/custom-dialog';
import { customPanel, type Content } from '@candlespan/core/custom-panel';
import { deposit } from '../deposit.ts';
import { createMarket } from '../made-up-market.ts';

const { datafeed } = createMarket({ seed: 7, start: 100 });

/** Fills the element that the chart gives it. Here you can also start a component of React, Angular or Vue. */
const news: Content = (element, chart) => {
  const text = element.appendChild(document.createElement('p'));
  // The returned function ends it when the panel closes.
  return chart.watch(({ symbol }) => {
    text.textContent = `Nothing has happened to ${symbol} today.`;
  });
};

const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  symbol: 'ACME',
  interval: '5s',
  datafeed,
  // One module for each button, panel or dialog. They stand in this order.
  modules: [
    customButton({
      name: 'alert',
      label: 'Alert me',
      onPress: ({ state }) => console.log('an alert for', state.symbol),
    }),
    customPanel({ name: 'news', title: 'News', content: news, open: true }),
    customDialog({
      name: 'deposit',
      title: 'Deposit',
      button: { label: 'Deposit', look: 'primary' },
      content: deposit,
    }),
  ],
});

// Each has its API under its name: chart.modules.deposit?.open()
chart.modules.news?.update({ title: 'News of today' });
