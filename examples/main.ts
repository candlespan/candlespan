import type { ChartError, Datafeed } from '../src/index.ts';
import { BINANCE_INTERVALS } from './binance-rest.ts';
import { createBinanceDatafeed } from './binance.ts';
import { createChartGrid } from './chart-grid.ts';
import { createChartModules } from './chart-modules.ts';
import { createErrorBanner } from './error-banner.ts';
import { createSymbolSearch } from './symbols.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const themeSelect = element<HTMLSelectElement>('theme');
const languageSelect = element<HTMLSelectElement>('language');
const countSelect = element<HTMLSelectElement>('count');

const network = { fetch: window.fetch.bind(window), WebSocket };
const banner = createErrorBanner(element('error'), () => charts.focus());
// An error leaves the page when what it is about works again. That bars arrive says nothing about a module.
// Nor about a stored text, which has the same code as wrong bars.
const isAboutData = ({ code, message }: ChartError) =>
  !['module-failed', 'module-error', 'save-failed'].includes(code) && !message.startsWith('"saved');

const search = createSymbolSearch(network);
const modulesFor = createChartModules(async (text, signal) => {
  const matches = await search(text, signal);
  banner.clear(({ module }) => module === 'symbolSearch');
  return matches;
});

const feed = createBinanceDatafeed(network);
const datafeed: Datafeed = {
  ...feed,
  async getBars(request, signal) {
    const bars = await feed.getBars(request, signal);
    // Bars that fail the checks bring it back.
    if (!signal.aborted) {
      banner.clear(isAboutData);
    }
    return bars;
  },
};

const charts = createChartGrid(element('charts'), {
  datafeed,
  onError: banner.show,
  onChange(state, index) {
    if (state.symbol !== symbol) {
      showSymbol(state.symbol);
    }
    if (index === 0 && state.interval !== interval) {
      interval = state.interval;
      keep('interval', interval);
      banner.clear(isAboutData);
    }
  },
  onSaved: () => banner.clear(({ code }) => code === 'save-failed'),
});

// In the address, so that both are there after a reload, and any name can be tried: ?symbol=NOPE
const address = new URL(location.href);
let symbol = address.searchParams.get('symbol')?.trim().toUpperCase() || 'BTCUSDT';
let interval = BINANCE_INTERVALS.find((each) => each === address.searchParams.get('interval')) ?? '1m'; // of the first chart

function keep(name: 'symbol' | 'interval', value: string): void {
  address.searchParams.set(name, value);
  history.replaceState(null, '', address);
}

const modules = () => modulesFor(themeSelect.value, languageSelect.value);

/** Picked in the search of one chart, for all of them. */
function showSymbol(picked: string): void {
  symbol = picked;
  keep('symbol', symbol);
  banner.clear(isAboutData);
  charts.update({ symbol });
}

function showLook(): void {
  document.documentElement.dataset.theme = themeSelect.value;
  charts.update({ modules: modules() });
}

function build(): void {
  const count = Number(countSelect.value);
  banner.clear();
  charts.build(count, { symbol, interval, modules: modules() });
}

themeSelect.addEventListener('change', showLook);
languageSelect.addEventListener('change', showLook);
countSelect.addEventListener('change', build);

// A reload may restore what was chosen in the controls.
showLook();
build();
