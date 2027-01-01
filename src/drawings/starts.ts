import { intervalMs, isInterval } from '../interval.ts';
import { sameJson } from '../json.ts';
import { isObject } from '../tell-page.ts';
import type { Interval } from '../types.ts';
import { inputsOf } from './stored-list.ts';
import type { AnyTool, DrawingInput, DrawingInputValues } from './tools/define.ts';
import type { StoredDrawing } from './types.ts';

/** What new drawings of a tool begin with. */
export type DrawingStart = Pick<StoredDrawing, 'inputs' | 'from' | 'upTo'>;
/** By the `id` of the tool. */
export type DrawingStarts = Readonly<Record<string, DrawingStart>>;

/** What the setting takes. A tool that we cannot read begins as it always does. */
export function readStarts(value: unknown): DrawingStarts {
  if (!isObject(value) || Array.isArray(value)) {
    throw new TypeError('What new drawings begin with has to be an object');
  }
  return Object.fromEntries(
    Object.entries(value).filter(([, start]) => isObject(start) && isObject((start as DrawingStart).inputs)),
  );
}

/** The look of a drawing without its words: they are about this one. */
export function startFrom(tool: AnyTool, { inputs, from, upTo }: DrawingStart): DrawingStart {
  const { inputs: known }: { inputs: Readonly<Record<string, DrawingInput>> } = tool;
  const look = Object.entries(inputsOf(tool, inputs)).filter(([name]) => known[name]!.type !== 'text');
  return { inputs: Object.fromEntries(look) as DrawingInputValues, ...(from && { from }), ...(upTo && { upTo }) };
}

export const isSameStart = (one: DrawingStart, other: DrawingStart): boolean => sameJson(one, other);

/** Whether the first one is longer. One that nobody can read, as from a later version, is no limit. */
export const isLonger = (one: Interval | null | undefined, other: Interval | null | undefined): boolean =>
  isInterval(one) && isInterval(other) && intervalMs(one) > intervalMs(other);

/** A drawing "up to 5m" is away on 1h, and one "from 1h" on 5m. Two limits that leave nothing, as a version without `from` can store them, are none. */
export const isAwayOn = ({ from, upTo }: Pick<StoredDrawing, 'from' | 'upTo'>, interval: Interval): boolean =>
  !isLonger(from, upTo) && (isLonger(interval, upTo) || isLonger(from, interval));
