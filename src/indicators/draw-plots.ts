import type { Frame, Painter, PointerAt } from '../module-types.ts';
import { nearLine } from '../scale/near-line.ts';
import type { InputValues, Plot } from './define.ts';

const LINE_WIDTH = 1.5;
const POINT_WIDTH = 4;

/** One plot in one frame. */
export interface Picture {
  readonly plot: Plot;
  readonly values: Float64Array;
  readonly inputs: InputValues;
  /** The color that a bar has of its own. */
  colorAt(bar: number): string | undefined;
}

/** So many bars later it is drawn, below 0 earlier. */
export function shiftOf(plot: Plot, inputs: InputValues): number {
  if (plot.type === 'columns') {
    return 0;
  }
  const count = (of: number | string | undefined) => (typeof of === 'string' ? (inputs[of] as number) : (of ?? 0));
  return (plot.type === 'mark' ? 0 : count(plot.ahead)) - count(plot.back);
}

/** The places that are drawn, as numbers of bars: one more at both ends, so that a line goes on to the edge of the pane. */
export function drawnFrom(
  { bars, from, to, width, index }: Frame,
  shift: number,
): readonly [first: number, last: number] {
  // Right of the last bar there can be more of what is drawn later.
  const end = shift > 0 && to >= bars.length - 1 ? index(width) : to;
  return [Math.max(0, shift, from - 1), Math.min(bars.length - 1 + shift, end + 1)];
}

function drawColumns(
  painter: Painter,
  { from, to, bodyWidth, theme, x, y }: Frame,
  { plot, values, inputs, colorAt }: Picture,
): void {
  const own = plot.type === 'columns' && plot.color !== undefined ? (inputs[plot.color] as string) : undefined;
  const zero = y(0);
  for (let i = from; i <= to; i++) {
    const value = values[i]!;
    if (Number.isNaN(value)) {
      continue;
    }
    painter.rect(
      x(i) - bodyWidth / 2,
      zero,
      bodyWidth,
      y(value) - zero,
      colorAt(i) ?? own ?? (value < 0 ? theme.down : theme.up),
    );
  }
}

/** How far a pointer is from what `drawPlot` draws. */
export function distanceToPlot(
  frame: Frame,
  at: PointerAt,
  { type }: Plot,
  values: Float64Array,
  shift: number,
): number {
  const y = (bar: number) => frame.y(values[bar - shift] ?? NaN);
  if (type !== 'columns') {
    return nearLine(frame, at, y);
  }
  const [zero, end] = [frame.y(0), y(at.index)];
  // Below 0 in a column.
  return Number.isNaN(end) ? Infinity : Math.max(0, Math.min(zero, end) - at.y, at.y - Math.max(zero, end));
}

export function drawPlot(painter: Painter, frame: Frame, picture: Picture): void {
  const { plot, values, inputs, colorAt } = picture;
  if (plot.type === 'columns') {
    return drawColumns(painter, frame, picture);
  }
  // Not here: they need to know what else stands at a bar.
  if (plot.type === 'mark') {
    return;
  }
  const isLine = plot.type === 'line';
  const width = plot.width === undefined ? (isLine ? LINE_WIDTH : POINT_WIDTH) : (inputs[plot.width] as number);
  const shift = shiftOf(plot, inputs);
  const isGap = (i: number) => Number.isNaN(values[i] ?? NaN);

  // Those of one color that follow each other are one line.
  let color = '';
  let points: number[] = [];
  const end = () => void (points.length && painter.line(points, width, color));
  const [first, last] = drawnFrom(frame, shift);
  for (let place = first; place <= last; place++) {
    const i = place - shift;
    const point = [frame.x(place), frame.y(values[i]!)] as const;
    const next = colorAt(i) ?? (inputs[plot.color] as string);
    if (next !== color) {
      end();
      // The piece that ends at a bar has the color of that bar.
      points = isLine ? points.slice(-2) : [];
      color = next;
    }
    // A line from a point to itself is a dot.
    if (!isLine) {
      points.push(...point, ...point, NaN, NaN);
    } else {
      points.push(...point);
    }
    if (isLine && !isGap(i) && isGap(i - 1) && isGap(i + 1)) {
      painter.line([...point, ...point], width, color);
    }
  }
  end();
}
