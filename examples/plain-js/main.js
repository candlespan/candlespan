import { createChart } from '@candlespan/core';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { localSaved } from '@candlespan/core/storage';
import { dark, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';
import { createDatafeed } from './datafeed.js';

const element = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const symbol = /** @type {HTMLSelectElement} */ (element('symbol'));
const interval = /** @type {HTMLSelectElement} */ (element('interval'));
const toggle = element('toggle');
const stateText = element('state');
const errorText = element('error');

const LABELS = { loading: 'Loading', ready: 'Live', empty: 'No data', failed: 'Failed' };

const datafeed = createDatafeed(window);
/** @type {import('@candlespan/core').Chart | undefined} */
let chart;
let lastError = '';

const options = () => ({
  symbol: symbol.value,
  interval: /** @type {import('@candlespan/core').Interval} */ (interval.value),
});

function show(/** @type {import('@candlespan/core').ChartState} */ { status, live, message }) {
  stateText.textContent = status === 'ready' && !live ? 'Not live' : LABELS[status];
  // While the chart has failed, `message` says why.
  errorText.textContent = message ?? lastError;
}

// What the trader sets, in this browser. In place of 'you' goes your id of the trader, and 'main' names this chart.
const mine = localSaved('you', 'main');

// The lists begin where the trader was, unless they do not have that any more.
for (const [select, value] of /** @type {const} */ ([
  [symbol, mine.last?.symbol],
  [interval, mine.last?.interval],
])) {
  if ([...select.options].some((option) => option.value === value)) select.value = /** @type {string} */ (value);
}

function open() {
  const created = createChart(element('chart'), {
    ...options(),
    barWidth: mine.last?.barWidth,
    saved: mine.saved,
    onSave: mine.save,
    datafeed,
    modules: [
      theme({ ...dark, up: '#2dd4bf', down: '#fb7185' }), // your own colors
      volume(),
      // `initial` is for a trader who has never changed the list.
      indicators({ available: [sma, ema, rsi, macd], initial: [{ id: 'sma', inputs: { length: 50 } }] }),
    ],
    onChange: (state) => {
      mine.moved(state);
      show(state);
    },
    onError: (error) => {
      console.warn(error);
      lastError = `Last error: ${error.message}`;
      show(created.state);
    },
  });
  chart = created;
  // onChange starts with the first change.
  show(created.state);
}

for (const select of [symbol, interval]) {
  select.addEventListener('change', () => {
    lastError = '';
    chart?.update(options());
  });
}

// destroy() ends the subscription and removes what the chart added. Call it when your page drops the chart.
toggle.addEventListener('click', () => {
  lastError = errorText.textContent = '';
  if (chart) {
    chart.destroy();
    chart = undefined;
    stateText.textContent = 'Closed';
  } else open();
  toggle.textContent = chart ? 'Hide chart' : 'Show chart';
});

open();
