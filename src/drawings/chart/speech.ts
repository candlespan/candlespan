import type { ChartState } from '../../types.ts';
import { ofOwnTimes, type AnyTool } from '../tools/define.ts';
import type { DrawingPoint, StoredDrawing } from '../types.ts';
import type { ByHand } from './by-hand.ts';
import type { ChartDrawings } from './chart-drawings.ts';
import { timeOfPoint, type Words } from './words.ts';

/** Arrow keys that rest for so long, in ms. A screen reader could not follow each of them. */
const REST = 500;
/** An element that has just come has to be known to a screen reader before its text is. */
const SOON = 100;

/** What a screen reader hears of the keys. The mouse and the market say nothing. */
export interface Speech {
  /** `isStart`: the tool has been turned on, so its name comes first. */
  crosshair(byHand: ByHand, isStart: boolean): void;
  /** Enter has set a point. */
  pointSet(byHand: ByHand): void;
  added(drawing: StoredDrawing, tool: AnyTool): void;
  moved(drawing: StoredDrawing, tool: AnyTool): void;
  removed(tool: AnyTool): void;
  end(): void;
}

/** `say` puts a text where screen readers find it. Of several that wait only the last one is said. */
export function createSpeech(
  drawings: Pick<ChartDrawings, 'scene'>,
  words: Pick<Words, 'text' | 'format'> & { state(): Pick<ChartState, 'timezone' | 'language'> },
  say: (text: string) => void,
): Speech {
  const { text, format } = words;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const later = (wait: number, text: string) => {
    clearTimeout(waiting);
    waiting = setTimeout(() => say(text), wait);
  };
  const placeOf = (point: DrawingPoint) => {
    const { timezone, language } = words.state();
    const isGuess = drawings.scene?.places.indexOf(point.time, point.interval)?.approximate ?? false;
    return { time: timeOfPoint(point, isGuess, timezone ?? 'UTC', language.locale), price: format(point.price) };
  };
  /** Its first and its last place. A time says something where a price says nothing. */
  const endsOf = ({ points: all }: StoredDrawing, tool: AnyTool) => {
    const points = ofOwnTimes(all, tool);
    const saidOf = (point: DrawingPoint) => placeOf(point)[tool.price === 'none' ? 'time' : 'price'];
    return { from: saidOf(points[0]!), to: points.length > 1 ? saidOf(points.at(-1)!) : null };
  };
  return {
    crosshair({ cross, tool }, isStart) {
      if (!cross) {
        return;
      }
      const { time, price } = placeOf(cross);
      later(REST, `${isStart ? `${text(tool.name)}, ` : ''}${time}, ${price}`);
    },
    pointSet({ draft: { set }, tool }) {
      const values = { number: set.length, count: tool.points, ...placeOf(set.at(-1)!) };
      const name: string | undefined = tool.pointNames?.[set.length - 1];
      if (name !== undefined) {
        return later(SOON, `${text(name)}: ${values.time}, ${values.price}`);
      }
      // Nobody knows yet how many it will have.
      if (tool.maxPoints !== undefined) {
        return later(SOON, text('Point {number}: {time}, {price}', values));
      }
      later(SOON, text('Point {number} of {count}: {time}, {price}', values));
    },
    added(drawing, tool) {
      const { from, to } = endsOf(drawing, tool);
      const name = text(tool.name);
      later(
        SOON,
        to !== null
          ? text('{tool} added, {from} to {to}', { tool: name, from, to })
          : text('{tool} added, {price}', { tool: name, price: from }),
      );
    },
    moved(drawing, tool) {
      const { from, to } = endsOf(drawing, tool);
      const name = text(tool.name);
      later(REST, to !== null ? text('{tool}, {from} to {to}', { tool: name, from, to }) : `${name}, ${from}`);
    },
    removed: (tool) => later(SOON, text('{tool} removed', { tool: text(tool.name) })),
    end: () => clearTimeout(waiting),
  };
}
