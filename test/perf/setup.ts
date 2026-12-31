import type { ChartControls } from '../../src/chart/chart-controls.ts';
import type { FrameLayout } from '../../src/chart/frame-layout.ts';
import type { PaneSource } from '../../src/chart/panes.ts';
import type { ViewState } from '../../src/chart/view-state.ts';
import { createChart } from '../../src/index.ts';
import type { Bar, Chart, ChartOptions, Datafeed } from '../../src/types.ts';
import { ArrayDatafeed } from '../helpers/array-datafeed.ts';

/** What the benchmark reaches into. */
export interface Internals {
  picture: { draw(): void; drawNow(): void; layout: Pick<FrameLayout, 'visible' | 'width'> | null };
  viewState: ViewState;
  controls: ChartControls;
  loader: { bars: readonly Bar[] };
  host: { panes: readonly PaneSource[] };
}

export type OpenedChart = Chart & Internals;

export type Options = Omit<ChartOptions, 'symbol' | 'interval'>;

export function openChart(width: string, height: string, options: Options): OpenedChart {
  const box = document.body.appendChild(document.createElement('div'));
  Object.assign(box.style, { width, height, display: 'inline-block', verticalAlign: 'top' });
  return createChart(box, { symbol: 'PERF', interval: '1m', ...options }) as OpenedChart;
}

/** Sends the open bar with another price, or a new bar. */
export type Tick = (opensBar: boolean) => void;

/**
 * Serves all bars at once and ignores the limit, so that all of them are loaded. `live` gets the function that sends
 * live bars, and returns what stops it from calling that.
 */
export function datafeed(bars: readonly Bar[], live?: (tick: Tick) => () => void): Datafeed {
  const history = new ArrayDatafeed(bars);
  return {
    resolveSymbol: async (symbol) => ({ id: symbol, name: symbol, tickSize: 0.01, timezone: 'UTC', intervals: ['1m'] }),
    getBars: (request) => history.getBars({ ...request, limit: bars.length }),
    subscribeBars(_, { onBar }) {
      if (!live) {
        return () => {};
      }
      let last = bars.at(-1)!;
      let ticks = 0;
      onBar(last);
      return live((opensBar) => {
        ticks++;
        if (opensBar) {
          last = { ...last, time: last.time + 60_000, open: last.close };
        }
        const close = last.open + Math.sin(ticks);
        last = { ...last, close, high: Math.max(last.high, close), low: Math.min(last.low, close) };
        onBar(last);
      });
    },
  };
}
