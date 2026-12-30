import { LayerData } from '../../src/chart/layer-data.ts';
import type { Frame, ModuleEntry, Painter } from '../../src/module-types.ts';
import type { Bar } from '../../src/types.ts';
import { FakeChart } from './fake-module.ts';

export type Rect = Parameters<Painter['rect']>;
export type Line = Parameters<Painter['line']>;
export type Fill = Parameters<Painter['fill']>;

/**
 * Draws the type of its modules so that the result can be read: bar 0 stands at x = 50, each other one 10 further, and
 * the price 20 at y = 80. Bodies are 7 wide, and wicks 1.
 */
export class TypeChart {
  readonly fake = new FakeChart();
  private readonly data = new LayerData();

  constructor(...modules: ModuleEntry[]) {
    this.fake.host.set(modules);
  }

  get errors(): string[] {
    return this.fake.errors.map(({ message }) => message);
  }

  /** The id of the type. */
  get shown(): string {
    return this.fake.host.type?.id ?? 'candles';
  }

  /** What the type asks its painter for in one frame of the chart, null for the candles. `order` has the kind of each shape. */
  frame(
    bars: readonly Bar[],
    at: Partial<Frame> = {},
  ): { rects: Rect[]; lines: Line[]; fills: Fill[]; order: string[] } | null {
    const { panes, type } = this.fake.host;
    if (!type) return null;
    const { layer } = type;
    const { theme, info } = this.fake.state.current;
    const { from = 0, to = bars.length - 1 } = at;
    const [rects, lines, fills, order]: [Rect[], Line[], Fill[], string[]] = [[], [], [], []];
    this.data.update(panes, { bars, symbol: info!, complete: true, interval: '1D' });
    layer.range?.(from, to);
    layer.draw(
      {
        rect: (...rect) => void (rects.push(rect), order.push('rect')),
        line: (points, ...look) => void (lines.push([Array.from(points), ...look]), order.push('line')),
        fill: (one, other, ...look) =>
          void (fills.push([Array.from(one), Array.from(other), ...look]), order.push('fill')),
        axisLabel() {},
        text() {},
      },
      {
        ...{
          bars,
          from,
          to,
          width: 100,
          height: 100,
          legendHeight: 0,
          barWidth: 10,
          bodyWidth: 7,
          wickWidth: 1,
          theme,
        },
        ...{
          x: (index) => 50 + 10 * index,
          y: (price) => 100 - price,
          value: (y) => 100 - y,
          index: (x) => Math.round((x - 50) / 10),
        },
        ...at,
      },
    );
    layer.legend?.(to);
    void layer.history;
    return { rects, lines, fills, order };
  }
}
