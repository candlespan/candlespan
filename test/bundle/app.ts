// Built by test/bundle.ts and never run: a page with a chart that loads each of its modules lazily.
import { createChart, type Datafeed, type Language } from '@candlespan/core';
import type { SymbolSearch } from '@candlespan/toolbar/symbol-search';
import type { Program, ScriptRun } from '@candlespan/scripts/run';
import type { ScriptsOptions } from '@candlespan/scripts';

declare const datafeed: Datafeed;
declare const search: SymbolSearch;
declare const ofTrader: ScriptsOptions;
declare const program: Program;
declare const run: ScriptRun;

createChart(document.body, {
  symbol: 'DEMO',
  interval: '1m',
  datafeed,
  modules: [
    () => import('@candlespan/core/theme').then(({ light, theme }) => theme(light)),
    () =>
      Promise.all([import('@candlespan/core/i18n'), import('@candlespan/core/i18n/pl')]).then(
        ([{ language }, { pl }]) => language(pl),
      ),
    () =>
      Promise.all([
        import('@candlespan/core/i18n'),
        import('@candlespan/indicators/i18n/pl'),
        import('@candlespan/scripts/i18n/pl'),
      ]).then(([{ language }, ...all]) => language(...(all.map(({ pl }) => pl) as [Language, ...Language[]]))),
    () => import('@candlespan/indicators/volume').then(({ volume }) => volume()),
    () => import('@candlespan/context-menu').then(({ contextMenu }) => contextMenu()),
    () =>
      import('@candlespan/core/custom-button').then(({ customButton }) =>
        customButton({ name: 'help', label: 'Help', onPress() {} }),
      ),
    () =>
      import('@candlespan/core/custom-panel').then(({ customPanel }) =>
        customPanel({ name: 'news', title: 'News', content() {} }),
      ),
    () =>
      import('@candlespan/core/custom-dialog').then(({ customDialog }) =>
        customDialog({ name: 'deposit', title: 'Deposit', content() {} }),
      ),
    () => import('@candlespan/toolbar/quote').then(({ quote }) => quote()),
    () =>
      import('@candlespan/chart-types').then(({ candles, chartType, line }) =>
        chartType({ available: [candles, line] }),
      ),
    () => import('@candlespan/chart-types/scales').then(({ priceScale }) => priceScale()),
    () => import('@candlespan/events').then(({ events }) => events({ source: [] })),
    () => import('@candlespan/alerts').then(({ alerts }) => alerts()),
    () => import('@candlespan/market-info').then(({ marketInfo }) => marketInfo({ source: { info: () => ({}) } })),
    () =>
      Promise.all([import('@candlespan/layouts'), import('@candlespan/core/storage')]).then(
        ([{ layouts, layoutStore }, { localLayouts }]) =>
          layouts({ store: layoutStore({ here: localLayouts('ann') }), chart: 'main' }),
      ),
    () => import('@candlespan/layouts/linked').then(({ linked }) => linked()),
    () => import('@candlespan/toolbar/more').then(({ more }) => more()),
    () => import('@candlespan/toolbar/navigation').then(({ navigation }) => navigation()),
    () => import('@candlespan/drawings').then(({ drawings, trendLine }) => drawings({ available: [trendLine] })),
    () => import('@candlespan/toolbar/chart-settings').then(({ chartSettings }) => chartSettings()),
    () => import('@candlespan/toolbar/interval-menu').then(({ intervalMenu }) => intervalMenu()),
    () => import('@candlespan/toolbar/picture').then(({ picture }) => picture()),
    () => import('@candlespan/core/view').then(({ view }) => view()),
    () => import('./studies.ts').then(({ studies }) => studies),
    () => import('@candlespan/toolbar/symbol-search').then(({ symbolSearch }) => symbolSearch({ search })),
    () => import('@candlespan/indicators/volume-studies').then(({ volumeStudies }) => volumeStudies()),
    () => import('@candlespan/compare').then(({ compare }) => compare({ search })),
  ],
});

// No module: a module gives it to the chart, with what is guarded.
void import('@candlespan/core/hit-list').then(({ hitList }) => hitList.open);
void import('@candlespan/core/legend-rows').then(({ legendRows }) => legendRows(() => null));
void import('@candlespan/indicators/math').then(({ pricesOf }) => pricesOf([], 'close'));
void import('@candlespan/core/built-intervals').then(({ builtIntervals }) => builtIntervals(datafeed, {}));
// The indicators get it.
void import('@candlespan/indicators/sets').then(({ indicatorSets }) => indicatorSets({ user: 'ann' }));
void import('@candlespan/core/links').then(({ links }) => links);
void import('@candlespan/core/places').then(({ places }) => places);
void import('@candlespan/core/other-symbols').then(({ otherSymbols, pricesAt }) => [
  otherSymbols,
  pricesAt([], [], { interval: '1D', timezone: 'UTC' }),
]);
void import('@candlespan/core/point-input').then(({ pointInput }) => pointInput({ press() {}, cancel() {} }));
// What the page keeps between two visits.
void import('@candlespan/core/storage').then(({ localSaved }) => localSaved('ann', 'main').saved);

// No modules of a chart: the indicators get them.
void import('@candlespan/scripts').then(({ scripts }) => scripts(ofTrader));
// With `open()` it loads the rest of the editor.
void Promise.all([import('@candlespan/scripts/editor'), import('@candlespan/scripts')]).then(
  ([{ scriptEditor }, { scripts }]) => scriptEditor({ scripts: scripts(ofTrader) }),
);
// For tests of a script, without a chart.
void import('@candlespan/scripts/run').then(({ runWithoutSandbox }) => runWithoutSandbox(program, run));
