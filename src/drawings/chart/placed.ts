import { intervalMs } from '../../interval.ts';
import type { Frame } from '../../module-types.ts';
import type { AnyTool, FillShape, DrawingInputValues, Px, Shape, TextShape } from '../tools/define.ts';
import { handlesOf, timeOf } from '../tools/define.ts';
import type { StoredDrawing } from '../types.ts';
import type { Scene } from './dragged.ts';
import { standsAt, withTimes } from './points.ts';
import { strokesOf, type Stroke } from './strokes.ts';
import type { Words } from './words.ts';

/** What a drawing is in one picture. */
export interface Placed {
  readonly strokes: readonly Stroke[];
  readonly fills: readonly FillShape[];
  readonly texts: readonly TextShape[];
  readonly points: readonly Px[];
  /** In the order of the tool. Without all of its points there are none. */
  readonly handles: readonly Px[];
  /** A point is a guess: dotted. */
  readonly approximate: boolean;
}

type BarAt = (number: number) => Frame['bars'][number] | undefined;

/** One for each list of bars, and that is another one after each price. */
const readers = /* @__PURE__ */ new WeakMap<Frame['bars'], BarAt>();

function barAtOf(bars: Frame['bars']): BarAt {
  const barAt = readers.get(bars) ?? ((number) => bars[number]);
  readers.set(bars, barAt);
  return barAt;
}

/** With one point of several there is only that. From two on the last one stands for those that are missing. Null: a point has no place, or none on this scale. */
export function placed(
  { points: given, inputs }: Pick<StoredDrawing, 'points' | 'inputs'>,
  tool: AnyTool,
  { frame, places, series }: Scene,
  words: Words,
): Placed | null {
  const points = withTimes(given, tool);
  const { width, height, y } = frame;
  const time = timeOf(tool);
  const found = points.map((point) => standsAt(point, places, series));
  if (time === 'slope' && found.includes(null)) {
    return null;
  }
  const pixels = points.map(({ price }, i): Px => {
    const place = found[i];
    // Left of the picture, also while its first bar is in view.
    const x = place ? frame.x(place.index) : Math.min(0, frame.x(0)) - width;
    // Where its time stands says nothing, so its handle can always be reached.
    const top = tool.price === 'none' && !(y(price) >= 0 && y(price) < height) ? height / 2 : y(price);
    return [time === 'none' && (x < 0 || x >= width) ? width / 2 : x, top];
  });
  if (!pixels.flat().every(Number.isFinite)) {
    return null;
  }
  const isWhole = points.length >= tool.points;
  const each = Array.from({ length: Math.max(tool.points, points.length) }, (_, i) => Math.min(i, points.length - 1));
  const drawing = {
    points: each.map((i) => pixels[i]!),
    prices: each.map((i) => points[i]?.price as number),
    bars: each.map((i) => (found[i] ? Math.floor(found[i].index) : null)),
    inputs,
    width,
    height,
    y,
    barAt: barAtOf(frame.bars),
    ...words,
  };
  const drawn: readonly Shape[] = isWhole || points.length > 1 ? tool.shapes(drawing) : [];
  const wanted: readonly Px[] = isWhole && tool.pointsAt ? tool.pointsAt(drawing) : pixels;
  // One without a place, as a price below 0 on a logarithm, could not be dragged. Untyped code can give too few.
  const seen = wanted.length === pixels.length && wanted.flat().every(Number.isFinite) ? wanted : pixels;
  return {
    strokes: strokesOf(drawn, frame),
    fills: drawn.filter((shape) => 'fill' in shape),
    // One without a place, as a level below 0 on a logarithm, would be under every pointer.
    texts: drawn.flatMap((shape) => ('text' in shape && shape.at.every(Number.isFinite) ? [shape] : [])),
    points: seen,
    handles: isWhole
      ? handlesOf(tool, points.length).map(([time, price]): Px => [seen[time]![0], seen[price]![1]])
      : [],
    approximate: time !== 'none' && found.some((place) => place?.approximate),
  };
}

const goesOn = ({ extend }: DrawingInputValues, { endless }: AnyTool) =>
  endless === true || (extend !== undefined && extend !== 'none');

/**
 * Whether it could be seen once older bars are there: a point is before the first bar, and another one is not or the line goes on. One that
 * ends before the bars needs none, and neither does one without a slope: its start stands left of the picture.
 */
export function needsOlder(
  { points, inputs }: Pick<StoredDrawing, 'points' | 'inputs'>,
  tool: AnyTool,
  { places }: Scene,
): boolean {
  if (timeOf(tool) !== 'slope') {
    return false;
  }
  const isMissing = withTimes(points, tool).map(({ time, interval }) => places.indexOf(time, interval) === null);
  return isMissing.includes(true) && (isMissing.includes(false) || goesOn(inputs, tool));
}

/** Whether it would be cut, or gone from the picture, without the bars before `time`. A bar can stand up to one interval beside its date. */
export function startsBefore(
  time: number,
  { points: given, inputs }: Pick<StoredDrawing, 'points' | 'inputs'>,
  tool: AnyTool,
): boolean {
  if (timeOf(tool) !== 'slope') {
    return false;
  }
  const points = withTimes(given, tool);
  const mayLose = points.some((point) => point.time - intervalMs(point.interval) < time);
  return mayLose && (goesOn(inputs, tool) || points.some((point) => point.time + intervalMs(point.interval) > time));
}
