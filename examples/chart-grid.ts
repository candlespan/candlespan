import {
  createChart,
  type Chart,
  type ChartOptions,
  type ChartState,
  type Interval,
  type ModuleEntry,
} from '../src/index.ts';
import { localSaved } from '../src/storage.ts';

// The other three of four charts show the same symbol in other intervals.
const OTHERS: Interval[] = ['15m', '1h', '1D', '4h'];

interface Shared extends Pick<ChartOptions, 'datafeed' | 'onError'> {
  /** `index` is the place of the chart in the grid. */
  onChange(state: ChartState, index: number): void;
  /** After a change of the trader that the browser has stored. */
  onSaved(): void;
}

/**
 * One chart, or several with the same symbol and modules. `element` holds nothing else. Each chart keeps what is set in it,
 * under its place in the grid.
 */
export function createChartGrid(element: HTMLElement, { onSaved, onChange, ...shared }: Shared) {
  let charts: Chart<ModuleEntry>[] = [];
  return {
    /** Replaces all charts. `interval` is the one of the first. */
    build(count: number, { interval, ...options }: Pick<ChartOptions, 'symbol' | 'interval' | 'modules'>) {
      charts.forEach((chart) => chart.destroy());
      const intervals = [interval, ...OTHERS.filter((each) => each !== interval)].slice(0, count);
      const cells = intervals.map(() => document.createElement('div'));
      element.dataset.charts = String(count);
      element.replaceChildren(...cells);
      charts = cells.map((cell, i) => {
        const { saved, save } = localSaved('example', `c${i}`);
        const onSave: ChartOptions['onSave'] = (now, before) => {
          save(now, before);
          onSaved();
        };
        return createChart(cell, {
          ...shared,
          ...options,
          interval: intervals[i]!,
          saved,
          onSave,
          onChange: (state) => onChange(state, i),
        });
      });
    },
    update: (changes: Partial<Pick<ChartOptions, 'symbol' | 'modules'>>) =>
      charts.forEach((chart) => chart.update(changes)),
    focus: () => element.querySelector<HTMLElement>('[aria-roledescription=chart]')?.focus(),
  };
}
