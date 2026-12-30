import type { Chart, ChartState, Interval } from '@candlespan/core';
import { localSaved } from '@candlespan/core/storage';
import { dark, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';
import { createDatafeed } from './datafeed.ts';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const symbol = element<HTMLSelectElement>('symbol');
const interval = element<HTMLSelectElement>('interval');
const toggle = element<HTMLButtonElement>('toggle');
const stateText = element('state');
const errorText = element('error');

const LABELS: Record<ChartState['status'], string> = {
  loading: 'Loading',
  ready: 'Live',
  empty: 'No data',
  failed: 'Failed',
};

// What the trader sets, in this browser. In place of 'you' goes your id of the trader, and 'main' names this chart.
const mine = localSaved('you', 'main');

// The lists begin where the trader was, unless they do not have that any more.
for (const [select, value] of [
  [symbol, mine.last?.symbol],
  [interval, mine.last?.interval],
] as const) {
  if (value && [...select.options].some((option) => option.value === value)) select.value = value;
}

// The controls are on the page already, the chart is loaded after them.
const { createChart } = await import('@candlespan/core').catch((error: unknown) => {
  stateText.textContent = LABELS.failed;
  errorText.textContent = 'The chart could not be loaded';
  throw error;
});
const datafeed = createDatafeed(window);
const modules = [
  theme({ ...dark, up: '#2dd4bf', down: '#fb7185' }), // your own colors
  volume(),
  // Loaded by the chart when it starts. The prices do not wait for it. `initial` is for a trader who has never changed the list.
  () =>
    import('@candlespan/indicators').then(({ ema, indicators, macd, rsi, sma }) =>
      indicators({ available: [sma, ema, rsi, macd], initial: [{ id: 'sma', inputs: { length: 50 } }] }),
    ),
];
let chart: Chart | undefined;
let lastError = '';

const options = () => ({ symbol: symbol.value, interval: interval.value as Interval });

function show({ status, live, message }: ChartState) {
  stateText.textContent = status === 'ready' && !live ? 'Not live' : LABELS[status];
  // While the chart has failed, `message` says why.
  errorText.textContent = message ?? lastError;
}

function open() {
  const created = createChart(element('chart'), {
    ...options(),
    barWidth: mine.last?.barWidth,
    saved: mine.saved,
    onSave: mine.save,
    datafeed,
    modules,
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
toggle.disabled = false;
