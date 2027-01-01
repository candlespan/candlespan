import { createChart, type Datafeed, type Interval } from '@candlespan/core';
import { area, bars, candles, chartType, line } from '@candlespan/chart-types';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { quote, type QuoteOptions } from '@candlespan/toolbar/quote';
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search';
import { dark, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';

export interface LedgerOptions {
  datafeed: Datafeed;
  symbol: string;
  interval?: Interval;
  search: SymbolSearch;
  /** The price that the change of the day is counted from. */
  since?: QuoteOptions['since'];
}

/** Puts a chart and its controls into the element of ledger.html. `destroy()` of the result ends it. */
export function ledger(shell: HTMLElement, { datafeed, symbol, interval = '1h', search, since }: LedgerOptions) {
  const part = (name: string): HTMLElement => {
    const found = shell.querySelector<HTMLElement>(`.ledger-${name}`);
    if (!found) {
      throw new Error(`ledger.html has no element with the class "ledger-${name}"`);
    }
    return found;
  };

  const chart = createChart(part('plot'), {
    datafeed,
    symbol,
    interval,
    // The order here is the order in the bar.
    modules: [
      theme(dark),
      symbolSearch({ search, place: part('symbol') }),
      quote({ since, place: part('symbol') }),
      intervalMenu({ place: part('buttons') }),
      chartType({ available: [candles, bars, line, area], place: part('buttons') }),
      indicators({ available: [sma, ema, rsi, macd], place: part('buttons') }),
      volume(),
    ],
  });
  chart.applyTheme(shell);
  return chart;
}
