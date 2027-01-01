import { createChart, type Chart, type Interval } from '@candlespan/core';
import { linked } from '@candlespan/layouts/linked';
import { localSaved } from '@candlespan/core/storage';
import { datafeed as exchange } from '../made-up-exchange.ts';
import { startExercise, withExercise } from './exercise.ts';
import { createModules } from './modules.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const [box, pages, inUse, watchlist] = [element('charts'), element('pages'), element('in-use'), element('watchlist')];

// One object for all charts. They share the symbol and the crosshair, and each one has an interval of its own. A trader can change
// that for each chart under "Settings".
const link = linked();
// One row for all charts: its buttons belong to the chart in use. Without this line each chart has its own row.
link.placeRow(element('row'));

// Only for this page: two more symbols, for the exercise.
const datafeed = withExercise(exchange);

const PLACES: { name: string; interval: Interval }[] = [
  { name: 'first', interval: '5s' },
  { name: 'second', interval: '15s' },
  { name: 'third', interval: '30s' },
  { name: 'fourth', interval: '1m' },
];

function open({ name, interval }: (typeof PLACES)[number]): Chart {
  // Your id of the trader, and the name of this chart. It keeps what the trader sets in this chart.
  const mine = localSaved('demo-user', `several-charts-${name}`);
  return createChart(box.appendChild(document.createElement('div')), {
    symbol: 'ACME',
    interval,
    datafeed,
    modules: [...createModules(), link],
    saved: mine.saved,
    onSave: mine.save,
  });
}

// Four charts on a large screen, one at a time on a phone. A chart that opens later takes the symbol of the others.
const isPhone = matchMedia('(max-width: 700px)');
let charts: Chart[] = [];
let shown = PLACES[0]!;

function show(): void {
  for (const chart of charts) {
    chart.destroy();
  }
  box.replaceChildren();
  charts = (isPhone.matches ? [shown] : PLACES).map(open);
  for (const button of pages.children) {
    button.setAttribute('aria-pressed', String(button.textContent === shown.interval));
  }
}

for (const place of PLACES) {
  const button = document.createElement('button');
  button.textContent = place.interval;
  button.onclick = () => {
    shown = place;
    show();
  };
  pages.append(button);
}
isPhone.addEventListener('change', show);
show();

// Your watchlist changes all charts that share the symbol, in one step.
for (const button of watchlist.querySelectorAll('button')) {
  button.onclick = () => link.set({ symbol: button.textContent! });
}

// The header of your page follows the chart in use. By the time you hear of a new symbol, all linked charts have it.
link.watch(() => {
  inUse.textContent = link.activeChart ? `Chart in use: ${link.activeChart.symbol}` : '';
  for (const button of watchlist.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.textContent === link.activeChart?.symbol));
  }
});

startExercise(link, () => charts);
