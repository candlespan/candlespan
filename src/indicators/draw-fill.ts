import type { Frame, Painter } from '../module-types.ts';
import type { PlotFill, InputValues, Plot, Values } from './define.ts';
import { drawnFrom, shiftOf } from './draw-plots.ts';

/** In percent. */
const OPACITY = 10;

/**
 * Cuts the area between two lines where they cross. Both results lie on `other`: one goes along `first` where that is the
 * upper value, the other one where it is the lower one. `isUnder` is by point.
 */
function cut(first: readonly number[], other: readonly number[], isUnder: readonly boolean[]) {
  const [edge, over, under]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i < isUnder.length; i++) {
    const [x, one, two] = [first[2 * i]!, first[2 * i + 1]!, other[2 * i + 1]!];
    if (i && isUnder[i] !== isUnder[i - 1]) {
      const [oldX, oldOne, oldTwo] = [first[2 * i - 2]!, first[2 * i - 1]!, other[2 * i - 1]!];
      const way = (oldOne - oldTwo) / (oldOne - oldTwo - (one - two));
      const crossing = [oldX + way * (x - oldX), oldOne + way * (one - oldOne)];
      // Next to a gap there is none.
      if (Number.isFinite(way)) {
        for (const line of [edge, over, under]) {
          line.push(...crossing);
        }
      }
    }
    edge.push(x, two);
    over.push(x, isUnder[i] ? two : one);
    under.push(x, isUnder[i] ? one : two);
  }
  return { edge, over, under };
}

/** The area between two plots, with a second color where the first one is below the other one. */
export function drawFill(
  painter: Painter,
  frame: Frame,
  plots: Readonly<Record<string, Plot>>,
  values: Values,
  { between, color, below = color, opacity }: PlotFill,
  inputs: InputValues,
): void {
  const share = (opacity === undefined ? OPACITY : (inputs[opacity] as number)) / 100;
  const lines = between.map((name) => ({ values: values[name]!, shift: shiftOf(plots[name]!, inputs) }));
  const first: number[] = [];
  const other: number[] = [];
  const isUnder: boolean[] = [];
  // As far as both of them go.
  const ends = lines.map(({ shift }) => drawnFrom(frame, shift));
  for (
    let place = Math.max(...ends.map(([start]) => start));
    place <= Math.min(...ends.map(([, end]) => end));
    place++
  ) {
    const [one, two] = lines.map(({ values, shift }) => values[place - shift]!) as [number, number];
    const x = frame.x(place);
    first.push(x, frame.y(one));
    other.push(x, frame.y(two));
    isUnder.push(one < two);
  }
  if (inputs[color] === inputs[below]) {
    return painter.fill(first, other, inputs[color] as string, share);
  }
  const { edge, over, under } = cut(first, other, isUnder);
  painter.fill(over, edge, inputs[color] as string, share);
  painter.fill(under, edge, inputs[below] as string, share);
}
