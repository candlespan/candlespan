import { createChart, type Chart, type ChartOptions, type ModuleEntry } from '../index.ts';
import { changesBetween } from './changes.ts';
import { ChangeWatch } from './change-watch.ts';
import { DatafeedGate } from './datafeed-gate.ts';

/** How long a new list of modules waits while they fail, in milliseconds. */
const PAUSE = 2000;
const MODULES = 'A new module starts from the beginning, and while modules fail, a new list has to wait.';

const now = () => performance.now();

/** What a wrapper gives a chart only when it is made. */
type Once = Pick<ChartOptions, 'saved' | 'barWidth' | 'onChange'> & Required<Pick<ChartOptions, 'onError'>>;

/**
 * A chart, and the options that the page gave it last. A module may have changed them in the chart since then.
 * For a framework that can ask the page for its options again whenever something else on it changes.
 */
export class Running {
  readonly chart: Chart<ModuleEntry>;
  private options: ChartOptions;
  private readonly gate: DatafeedGate;
  private readonly modules: ChangeWatch;
  private failed = false; // a module, or it reported something, since the last list
  private pause: ReturnType<typeof setTimeout> | undefined; // while a new list waits

  constructor(container: HTMLElement, options: ChartOptions, once: Once, warn: (message: string) => void) {
    this.gate = new DatafeedGate(now, warn);
    this.modules = new ChangeWatch('modules', MODULES, now, warn);
    const onError: ChartOptions['onError'] = (error) => {
      this.failed ||= error.code === 'module-failed' || error.code === 'module-error';
      once.onError(error);
    };
    this.chart = createChart(container, { ...options, ...once, onError });
    this.options = options;
  }

  update(options: ChartOptions): void {
    const changes = changesBetween(this.options, options);
    // Another symbol or interval is a load anyway, so what changes with it is no mistake. With the datafeed itself: the chart
    // can have one that waits.
    if ('symbol' in changes || 'interval' in changes) {
      changes.datafeed = options.datafeed;
    } else {
      if (changes.datafeed) {
        changes.datafeed = this.gate.pass(changes.datafeed);
      }
      if (changes.modules && this.isPaused()) {
        delete changes.modules;
      }
    }
    this.chart.update(changes);
    this.options = options; // only now: a change that the chart refuses counts again with the next one
  }

  destroy(): void {
    clearTimeout(this.pause);
    this.chart.destroy();
  }

  /**
   * To be called for every new list. An app that writes a loader inline and keeps the error of a module renders for
   * every failure, and asks the server for the file again, without end. The chart keeps the list that it has then, and
   * takes the newest one after the pause.
   */
  private isPaused(): boolean {
    if (this.modules.changed() && this.failed) {
      this.pause ??= setTimeout(() => {
        this.pause = undefined;
        this.chart.update({ modules: this.options.modules });
      }, PAUSE);
    }
    this.failed = false;
    return this.pause !== undefined;
  }
}
