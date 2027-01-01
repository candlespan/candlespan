import { createChart } from '@candlespan/core';
import { bollingerBands, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { picture } from '@candlespan/toolbar/picture';
import { view } from '@candlespan/core/view';
import { datafeed } from '../made-up-days.ts';

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;

const chart = createChart(element('#chart'), {
  symbol: 'ACME',
  interval: '1D',
  datafeed,
  modules: [
    // None of our buttons: the page has its own.
    indicators({ available: [sma, bollingerBands, rsi, macd], initial: [{ id: 'sma' }], controls: false }),
    picture({ controls: false, caption: { text: 'your-platform.example' } }),
    view(),
  ],
});
const modules = await chart.ready();

/** The day of a bar. Its time is the start of that day in UTC. */
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

// After each pan, zoom and new bar, and at once.
modules.view.times.watch((now) => {
  element('#sight').textContent = now ? `${dayOf(now.from)} to ${dayOf(now.to)}` : '';
});

for (const button of document.querySelectorAll<HTMLElement>('[data-months]')) {
  button.onclick = async () => {
    const from = new Date();
    from.setUTCMonth(from.getUTCMonth() - Number(button.dataset.months));
    // Without `to` it ends with the newest bar and follows the next ones. Older bars are loaded for it.
    const isShown = await modules.view.times.set({ from: dayOf(from.getTime()) });
    if (!isShown) {
      console.log('The prices do not reach back so far, or the trader has moved the chart meanwhile');
    }
  };
}

// As a double click on the price axis does it, after somebody has dragged the prices.
element('#fit').onclick = () => modules.view.prices.set({ isAuto: true });

element('#add').onclick = () => {
  const { indicators } = modules;
  if (indicators.isOpen) {
    indicators.close();
  } else {
    indicators.open(element('#add'));
  }
};

// Or `take()`, which gives your page the PNG, for example for a server.
element('#save').onclick = () => modules.picture.save();
