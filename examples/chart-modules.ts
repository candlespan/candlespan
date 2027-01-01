import { language } from '../src/i18n.ts';
import { pl } from '../src/i18n/pl.ts';
import { pl as ofIndicators } from '../src/i18n/pl/indicators.ts';
import type { ModuleEntry } from '../src/index.ts';
import { linked } from '../src/linked.ts';
import { chartSettings } from '../src/menus/chart-settings.ts';
import { intervalMenu } from '../src/menus/interval-menu.ts';
import { more } from '../src/more.ts';
import type { SymbolSearch } from '../src/symbol-search.ts';
import { dark, light, theme } from '../src/theme.ts';
import { volume } from '../src/volume.ts';

/** Returns the modules for a look. The same call gives the same objects, so that what did not change keeps running. */
export function createChartModules(search: SymbolSearch): (look: string, locale: string) => ModuleEntry[] {
  const symbols = () => import('../src/symbol-search.ts').then(({ symbolSearch }) => symbolSearch({ search }));
  const compared = {
    title: 'Compared symbols',
    load: () => import('../src/compare.ts').then(({ compare }) => compare({ search })),
  };
  const types = {
    title: 'Chart type',
    load: () =>
      import('../src/chart-types.ts').then(
        ({ area, bars, baseline, candles, chartType, heikinAshi, hollowCandles, line }) =>
          chartType({ available: [candles, bars, line, area, hollowCandles, heikinAshi, baseline] }),
      ),
  };
  const scale = { title: 'Price scale', load: () => import('../src/scales.ts').then(({ priceScale }) => priceScale()) };
  const studies = () =>
    import('../src/indicators.ts').then(({ ema, indicators, macd, rsi, sma }) =>
      indicators({ available: [sma, ema, rsi, macd] }),
    );
  const drawings = {
    title: 'Drawings',
    load: () =>
      import('../src/drawings.ts').then(
        ({
          arrow,
          arrowDown,
          arrowUp,
          brush,
          callout,
          channel,
          cyclicLines,
          curve,
          drawings,
          ellipse,
          elliottCorrection,
          elliottImpulse,
          fibonacci,
          fibonacciChannel,
          fibonacciExtension,
          fibonacciFan,
          fibonacciTimeZones,
          headAndShoulders,
          horizontalLine,
          horizontalRay,
          longPosition,
          measure,
          path,
          pitchfork,
          priceLabel,
          ray,
          rectangle,
          regressionChannel,
          shortPosition,
          text,
          timeRange,
          trendLine,
          triangle,
          verticalLine,
          xabcd,
        }) =>
          drawings({
            available: [
              trendLine,
              horizontalLine,
              verticalLine,
              ray,
              horizontalRay,
              arrow,
              channel,
              regressionChannel,
              cyclicLines,
              fibonacci,
              fibonacciExtension,
              fibonacciChannel,
              fibonacciFan,
              fibonacciTimeZones,
              pitchfork,
              rectangle,
              triangle,
              ellipse,
              timeRange,
              path,
              curve,
              brush,
              xabcd,
              headAndShoulders,
              elliottImpulse,
              elliottCorrection,
              longPosition,
              shortPosition,
              measure,
              text,
              callout,
              priceLabel,
              arrowUp,
              arrowDown,
            ],
          }),
      ),
  };
  const dates = {
    title: 'Go to a date',
    load: () => import('../src/navigation.ts').then(({ navigation }) => navigation()),
  };
  const looks: Record<string, ModuleEntry> = { dark: theme(dark), light: theme(light) };
  const languages: Record<string, ModuleEntry[]> = { en: [], pl: [language(pl, ofIndicators)] };
  // Three favorites leave room in the row for undo and redo, so the chart does not move down with the first drawing.
  const always = [
    symbols,
    intervalMenu({ place: 'top', favorites: ['1m', '1h', '1D'] }),
    compared,
    types,
    scale,
    volume(),
    studies,
    drawings,
    dates,
    chartSettings(),
    linked(),
    more(),
  ];
  return (look, locale) => [looks[look]!, ...languages[locale]!, ...always];
}
