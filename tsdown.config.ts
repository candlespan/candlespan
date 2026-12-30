import { defineConfig } from 'tsdown';
import { INTERNAL, isPeer } from './build/packages.ts';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/tradingview.ts',
    'src/theme.ts',
    'src/theme/ledger.ts', // each look of ours can be loaded alone
    'src/i18n.ts',
    'src/i18n/*.ts', // every language is an entry point of its own
    'src/i18n/*/{indicators,scripts}.ts', // and what it has for another package
    'src/volume.ts',
    'src/chart-types.ts',
    'src/indicators.ts',
    'src/indicators/math.ts',
    'src/indicators/sets.ts',
    'src/indicators/volume-studies.ts',
    'src/angular.ts',
    'src/react.ts',
    'src/vue.ts',
    'src/svelte.ts',
    'src/scales.ts',
    'src/script/run.ts',
    'src/scripts/files.ts',
    'src/scripts.ts',
    'src/drawings.ts',
    'src/scripts/editor.ts',
    'src/market-info.ts',
    'src/events.ts',
    'src/alerts.ts',
    'src/navigation.ts',
    'src/more.ts',
    'src/hit-list.ts',
    'src/legend-rows.ts',
    'src/other-symbols.ts',
    'src/links.ts',
    'src/places.ts',
    'src/compare.ts',
    'src/point-input.ts',
    'src/menus/{interval-menu,chart-settings}.ts',
    'src/linked.ts',
    'src/layouts.ts',
    'src/storage.ts',
    'src/context-menu.ts',
    'src/custom-button.ts',
    'src/custom-panel.ts',
    'src/custom-dialog.ts',
    'src/quote.ts',
    'src/picture.ts',
    'src/view.ts',
    'src/built-intervals.ts',
    'src/symbol-search.ts',
  ],
  platform: 'browser',
  deps: { neverBundle: [isPeer] }, // of a package, whose package.json tsdown does not read
  target: 'es2022',
  dts: true,
  sourcemap: true,
  // What several entry points need. `build/packages.ts` gives each file to its package.
  outputOptions: { chunkFileNames: `${INTERNAL}/[name]-[hash].js` },
  // It warns about 'use client' in src/react.ts, but keeps it. test/examples.ts checks that.
  inputOptions: { checks: { moduleLevelDirective: false } },
});
