import type { LoaderState } from '../data/loader.ts';
import type { ReloadingLoader } from '../data/switching-loader.ts';
import type { ChartOptions } from '../types.ts';
import type { ChartPicture } from './chart-picture.ts';
import type { Others } from './others.ts';
import { runAll } from './run-all.ts';
import type { SymbolScope } from './symbol-scope.ts';

export interface MainSymbolChart {
  /** The newest ones: whoever hears of a change may choose something else again. */
  options(): Pick<ChartOptions, 'symbol' | 'interval' | 'datafeed'>;
  readonly loader: Pick<ReloadingLoader, 'load' | 'reload'>;
  readonly others: Pick<Others, 'now' | 'stateChanged'>;
  readonly scope: Pick<SymbolScope, 'follow'>;
  readonly picture: Pick<ChartPicture, 'clear' | 'showTexts' | 'showState' | 'invalidate' | 'barsReplaced'>;
  /** The view and the crosshair of the old bars. */
  reset(): void;
  /** What is dragged and what modules have taken. Runs code of them. */
  end(changed: 'symbol' | 'interval'): void;
  /** Tells the state of the chart. */
  publish(): void;
  isDestroyed(): boolean;
}

/**
 * Loads what the chart shows, and what has to happen around it: nobody may see bars of the old symbol or interval with the new one.
 * Almost every call out of here runs code of the page, of a module or of a datafeed, which may call anything in here again.
 */
export class MainSymbol {
  state: LoaderState = { kind: 'loading' };
  /** A load follows at once, with the newest options. */
  clearing = false;
  private started = false; // modules come before the first load, and one may already choose another symbol
  private reloads = false; // the load that follows was also asked to load everything again
  private isReplaced = false; // all bars are others, and the picture still has the old ones
  private readonly chart: MainSymbolChart;

  constructor(chart: MainSymbolChart) {
    this.chart = chart;
  }

  /** The first load. */
  start(): void {
    this.started = true;
    this.load();
  }

  /** `changed`: why what is dragged ends. The first load ends nothing: a module may have taken the input in its `attach`. */
  load(changed?: 'symbol' | 'interval'): void {
    const { chart } = this;
    const { others, picture, scope } = chart;
    if (chart.isDestroyed()) {
      return;
    }
    // The first load is still to come, or one is about to begin: it takes the newest options.
    if (!this.started || this.clearing) {
      others.now?.wait();
      return scope.follow(chart.options().symbol);
    }
    // Before anything that runs code of the page or the datafeed: the state of the old bars must not be reported with
    // the new symbol.
    this.state = { kind: 'loading' };
    chart.reset();
    this.clearing = true;
    // All of them and then the load, also after one that throws: a chart that stays in here would never load again.
    runAll([
      () => {
        if (changed) {
          chart.end(changed);
        }
      },
      () => scope.follow(chart.options().symbol),
      // `load` tells that it loads, and whoever hears of that must not read bars of the old interval.
      () => others.now?.wait(),
      () => picture.clear(),
    ]);
    this.clearing = false;
    // By a listener that has heard that there is nothing to read any more.
    if (chart.isDestroyed()) {
      return;
    }
    const { reloads } = this;
    this.reloads = false;
    const { symbol, interval, datafeed } = chart.options();
    chart.loader.load(symbol, interval, datafeed, reloads);
    // The load reported its state, and onChange may have destroyed the chart.
    if (chart.isDestroyed()) {
      return;
    }
    // Also takes back a draw failure's message: loading to loading reports no state change.
    picture.showTexts();
    picture.invalidate();
  }

  reload(): void {
    // Not while the loader still has the old symbol, whose info would be told together with the new one.
    if (this.clearing) {
      this.reloads = true;
    } else {
      this.chart.loader.reload(this.chart.options().datafeed);
    }
  }

  /** The loader has replaced all bars. The state follows at once. */
  replaced(): void {
    this.isReplaced = true;
  }

  /** The loader has another state. */
  told(state: LoaderState): void {
    if (this.clearing) {
      return; // of the old symbol
    }
    const { chart, isReplaced, state: before } = this;
    const { others, picture } = chart;
    this.state = state;
    picture.showState();
    if (isReplaced) {
      this.isReplaced = false;
      // Not in the next frame: until then the old price would stand there with the new state.
      picture.barsReplaced();
    } else {
      picture.invalidate();
    }
    chart.publish();
    // The modules have only now heard of this state, and what they draw may depend on it.
    if (isReplaced) {
      picture.invalidate();
    }
    // Last: it runs code of a datafeed. And whoever has heard of the state may have begun another load.
    if (!chart.isDestroyed() && this.state === state) {
      others.stateChanged(before, state, isReplaced);
    }
  }
}
