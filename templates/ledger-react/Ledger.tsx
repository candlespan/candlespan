import type { Chart, ChartState, Datafeed, Interval } from '@candlespan/core';
import { area, bars, candles, chartType, line } from '@candlespan/chart-types';
import { ema, indicators, macd, rsi, sma } from '@candlespan/indicators';
import { intervalMenu } from '@candlespan/toolbar/interval-menu';
import { quote, type QuoteOptions } from '@candlespan/toolbar/quote';
import { CandlespanChart } from '@candlespan/react';
import { symbolSearch, type SymbolSearch } from '@candlespan/toolbar/symbol-search';
import { dark, theme } from '@candlespan/core/theme';
import { volume } from '@candlespan/indicators/volume';
import { useEffect, useMemo, useState } from 'react';
import './ledger.css';

export interface LedgerProps {
  /** This, `search` and `since` are compared by identity, so keep them outside of the component or in `useMemo`. */
  datafeed: Datafeed;
  /** What it starts with. The trader changes it then. */
  symbol: string;
  interval?: Interval;
  search: SymbolSearch;
  /** The price that the change of the day is counted from. */
  since?: QuoteOptions['since'];
}

export function Ledger({ datafeed, symbol, interval = '1h', search, since }: LedgerProps) {
  const [shown, setShown] = useState<Pick<ChartState, 'symbol' | 'interval'>>({ symbol, interval });
  const [chart, setChart] = useState<Chart | null>(null);
  // State and not refs: the modules need the elements, which are there after the first render.
  const [shell, setShell] = useState<HTMLElement | null>(null);
  const [symbolBox, setSymbolBox] = useState<HTMLElement | null>(null);
  const [buttons, setButtons] = useState<HTMLElement | null>(null);

  // The order here is the order in the bar.
  const modules = useMemo(
    () =>
      symbolBox &&
      buttons && [
        theme(dark),
        symbolSearch({ search, place: symbolBox }),
        quote({ since, place: symbolBox }),
        intervalMenu({ place: buttons }),
        chartType({ available: [candles, bars, line, area], place: buttons }),
        indicators({ available: [sma, ema, rsi, macd], place: buttons }),
        volume(),
      ],
    [symbolBox, buttons, search, since],
  );
  useEffect(() => (shell && chart ? chart.applyTheme(shell) : undefined), [shell, chart]);

  return (
    <div className="ledger" ref={setShell}>
      <header className="ledger-bar">
        <div className="ledger-symbol" ref={setSymbolBox} />
        <div className="ledger-tools">
          <div className="ledger-buttons" ref={setButtons} />
        </div>
      </header>
      {modules && (
        <CandlespanChart
          className="ledger-plot"
          ref={setChart}
          {...shown}
          datafeed={datafeed}
          modules={modules}
          onChange={({ symbol, interval }) => setShown({ symbol, interval })}
        />
      )}
    </div>
  );
}
