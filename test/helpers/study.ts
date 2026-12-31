import type { ChartModule, LegendRow, ModuleChart, Pane } from '../../src/module-types.ts';
import type { Bar, ChartState } from '../../src/types.ts';
import { withRows, type PlainLayer } from './plain-layer.ts';

export interface StudyOptions {
  own?: boolean; // in a pane of its own
  color?: string;
  layer?: Partial<PlainLayer>; // in place of its own functions
  actions?: LegendRow['actions'];
  element?: HTMLElement;
  attach?(chart: ModuleChart): void; // before anything else
}

/** A module as a broker writes it: the closes as a line, and in the legend the close as its pane formats it. */
export function study(name = 'test', { own, color = '#ffff00', layer, actions, element, attach }: StudyOptions = {}) {
  let bars: readonly Bar[] = [];
  let pane: Pane;
  const seen = {
    attached: 0,
    cleaned: 0,
    updates: [] as { last: number; length: number; symbol: string; complete: boolean }[],
    draws: 0,
    mixed: 0, // draws with other bars than those of the last update
    states: [] as ChartState[],
    chart: null as ModuleChart | null,
  };
  const module: ChartModule = {
    name,
    attach(chart) {
      seen.attached++;
      seen.chart = chart;
      attach?.(chart);
      chart.watch((state) => seen.states.push(state));
      if (element) {
        chart.addElement('top', element);
      }
      pane = own ? chart.addPane() : chart.main;
      const plain: PlainLayer = {
        update(data) {
          ({ bars } = data);
          seen.updates.push({
            last: bars.at(-1)!.close,
            length: bars.length,
            symbol: data.symbol.id,
            complete: data.complete,
          });
        },
        range(from, to) {
          const closes = bars.slice(from, to + 1).map((bar) => bar.close);
          return { min: Math.min(...closes), max: Math.max(...closes) };
        },
        draw(painter, { bars: drawn, from, to, x, y }) {
          seen.draws++;
          if (drawn !== bars) {
            seen.mixed++;
          }
          painter.line(
            bars.slice(from, to + 1).flatMap((bar, i) => [x(from + i), y(bar.close)]),
            2,
            color,
          );
        },
        legend: (index) => ({ label: name, values: [{ text: pane.format(bars[index]!.close), color }], actions }),
      };
      pane.addLayer(withRows(Object.defineProperties(plain, Object.getOwnPropertyDescriptors(layer ?? {}))));
      return () => void seen.cleaned++;
    },
  };
  return Object.assign(module, { seen });
}
