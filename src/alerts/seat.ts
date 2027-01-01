import type { Layer, ModuleChart } from '../module-types.ts';
import type { ChartState, Datafeed } from '../types.ts';

export type ChartData = Parameters<NonNullable<Layer['update']>>[0];

/** Which symbol the alerts can stand on now. Nothing of one datafeed counts on another one, where the same id can be another company. */
export class Seat {
  private readonly chart: Pick<ModuleChart, 'datafeed' | 'reportError'>;
  private state: ChartState | null = null;
  private data: ChartData | null = null;
  /** How often the page has given a source, and with which datafeed it was last seen. */
  private given = 0;
  private seen: { readonly datafeed: Datafeed; readonly given: number } | null = null;
  private isTold = false;
  private isUndrawn = false;

  constructor(chart: Pick<ModuleChart, 'datafeed' | 'reportError'>) {
    this.chart = chart;
  }

  /** The page has named the source, also if it is the same one. */
  sourceGiven(): void {
    this.given++;
  }

  setState(state: ChartState): void {
    this.state = state;
  }

  setData(data: ChartData): void {
    this.data = data;
    this.isUndrawn = false;
  }

  /** No picture has come for a while, as in a page that was opened in the background. */
  notDrawn(): void {
    this.isUndrawn = true;
  }

  /** A frame was drawn. Whatever order the page gives a datafeed and its source in: both are new until then. */
  drawn(): void {
    if (!this.now) {
      return;
    }
    this.seen = { datafeed: this.chart.datafeed(), given: this.given };
    this.isTold = false;
  }

  /** The bars that are drawn now. Null: none, those of another symbol, or of a datafeed that the source does not belong to. */
  get now(): ChartData | null {
    const { state, data } = this;
    if (!state || !data?.bars.length || state.status !== 'ready') {
      return null;
    }
    if (state.info?.id !== data.symbol.id || state.interval !== data.interval) {
      return null;
    }
    return this.isOurs() ? data : null;
  }

  /** The same, or only the symbol and no bars where nothing is drawn: enough to watch its prices. */
  get watched(): ChartData | null {
    const { state, isUndrawn } = this;
    if (this.now || !isUndrawn || state?.status !== 'ready' || !state.info || !this.isOurs()) {
      return this.now;
    }
    return { symbol: state.info, interval: state.interval, complete: false, bars: [], waited: 0 };
  }

  private isOurs(): boolean {
    const { seen, given } = this;
    if (!seen || seen.datafeed === this.chart.datafeed() || seen.given !== given) {
      return true;
    }
    if (!this.isTold) {
      this.isTold = true;
      this.chart.reportError(
        new Error(
          'The chart has another datafeed, so the alerts are not shown on it. Give the source that belongs to it with update({ source })',
        ),
      );
    }
    return false;
  }
}
