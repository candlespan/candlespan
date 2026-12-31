import { LayerData } from '../../src/chart/layer-data.ts';
import * as entry from '../../src/indicators.ts';
import { ActiveList } from '../../src/indicators/active-list.ts';
import type { KeyedIndicator } from '../../src/indicators/stored-list.ts';
import type { Layer, ModuleEntry, Painter } from '../../src/module-types.ts';
import type { Bar, Interval, SymbolInfo } from '../../src/types.ts';
import { bar } from './bars.ts';
import { FakeChart, themeOf } from './fake-module.ts';

const symbol = { id: 'AAPL', name: 'Apple', tickSize: 0.01, timezone: 'UTC', intervals: [] };

/** What a calculation knows besides the bars. */
export const about = (complete = true): entry.About => ({ complete, symbol, interval: '1D' });

export const barsOf = (closes: readonly number[]): Bar[] => closes.map((close, i) => bar(i * 60_000, close));

/** Without the menu, because it needs a DOM. */
export const indicators = <const A extends entry.Available>(options: entry.IndicatorsOptions<A>) =>
  entry.indicators({ controls: false, ...options });

/** A list that is stored nowhere. */
export function newList(available: readonly entry.AnyIndicator[]): ActiveList {
  let now: readonly KeyedIndicator[] = [];
  return new ActiveList(available, {
    get now() {
      return now;
    },
    from: 'page',
    opened: 0,
    set: (active = []) => void (now = active),
  });
}

interface Shown {
  bars: readonly Bar[];
  complete?: boolean;
  symbol?: SymbolInfo;
  interval?: Interval;
  from?: number;
  to?: number;
  at?: number; // the bar of the legend
}

/** Draws layers so that the result can be read: the center of bar 3 is at 3, and the value 47 is at the height 47. */
export class IndicatorChart {
  readonly fake = new FakeChart();
  data = new LayerData(); // or one with the clock of the test

  constructor(...modules: ModuleEntry[]) {
    this.fake.host.set(modules);
  }

  get errors(): string[] {
    return this.fake.errors.map(({ message }) => message);
  }

  /** What each layer of each pane shows, as in one frame of the chart. */
  frame({ bars, complete = true, symbol: info = symbol, interval = '1D', ...shown }: Shown) {
    const { panes } = this.fake.host;
    this.data.update(panes, { bars, symbol: info, complete, interval });
    return panes.map(({ layers, ...pane }) => ({
      range: pane.range,
      format: pane.format,
      layers: layers.map((layer) => drawn(layer, { bars, ...shown })),
    }));
  }
}

function drawn(layer: Layer, { bars, from = 0, to = bars.length - 1, at = to }: Shown) {
  const lines: { values: number[]; width: number; color: string }[] = [];
  const rects: { x: number; y: number; width: number; height: number; color: string }[] = [];
  const dots: { x: number; y: number; width: number; color: string }[] = [];
  const fills: { one: number[]; other: number[]; color: string; opacity: number | undefined }[] = [];
  const painter: Painter = {
    rect: (x, y, width, height, color) => void rects.push({ x, y, width, height, color }),
    line(points, width, color) {
      // A line from a point to itself is a dot.
      const [x, y, nextX, nextY] = Array.from(points);
      if (points.length === 4 && x === nextX && y === nextY) {
        return void dots.push({ x: x!, y: y!, width, color });
      }
      const values = Array<number>(bars.length).fill(NaN);
      for (let i = 0; i < points.length; i += 2) {
        if (!Number.isNaN(points[i])) {
          values[points[i]!] = points[i + 1]!;
        }
      }
      lines.push({ values, width, color });
    },
    fill: (one, other, color, opacity) =>
      void fills.push({ one: Array.from(one), other: Array.from(other), color, opacity }),
    axisLabel() {},
    text() {},
  };
  const range = layer.range?.(from, to) ?? null;
  layer.draw(painter, {
    bars,
    from,
    to,
    width: 16,
    height: 100,
    barWidth: 1,
    bodyWidth: 0.7,
    wickWidth: 1,
    legendHeight: 0,
    theme: themeOf('#000000'),
    x: (index: number) => index,
    y: (value: number) => value,
    value: (y: number) => y,
    index: (x: number) => Math.round(x),
  });
  const row = layer.legend?.(at) ?? null;
  return {
    range,
    lines,
    dots,
    rects,
    fills,
    row,
    label: row?.label,
    texts: row?.values.map(({ text }) => text),
    history: layer.history,
  };
}
