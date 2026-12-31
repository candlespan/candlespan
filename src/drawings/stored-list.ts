import { isInterval } from '../interval.ts';
import { keyed } from '../keyed.ts';
import { isObject } from '../tell-page.ts';
import type { AnyTool, DrawingInputValues } from './tools/define.ts';
import { checkInputs } from './tools/define.ts';
import type { DrawingPoint, StoredDrawing } from './types.ts';

/**
 * Not one that no Date can hold, as nanoseconds: who writes it as a date would throw. Nine days less, because the clock of an
 * exchange asks for the week around it, and for the day after.
 */
export const isTime = (time: unknown): boolean =>
  Number.isFinite(time) && Math.abs(time as number) < 8.64e15 - 9 * 864e5;

const isPart = (part: unknown): boolean => part === undefined || (typeof part === 'number' && part >= 0 && part < 1);

export const isPoint = (point: unknown): point is DrawingPoint =>
  isObject(point) &&
  isTime((point as DrawingPoint).time) &&
  Number.isFinite((point as DrawingPoint).price) &&
  isInterval((point as DrawingPoint).interval) &&
  isPart((point as DrawingPoint).part);

const isReadable = ({ tool, points, inputs }: StoredDrawing) =>
  typeof tool === 'string' && Array.isArray(points) && points.length > 0 && points.every(isPoint) && isObject(inputs);

/** What the setting takes. An entry that we cannot read is left out here, and the chart keeps it stored. */
export function readDrawings(value: unknown): readonly StoredDrawing[] {
  if (!Array.isArray(value)) {
    throw new TypeError('The drawings have to be a list');
  }
  return keyed<StoredDrawing>(value, 'symbolId').filter(isReadable);
}

/** Each stored value that does not fit any more is drawn with its default, and stays stored as it is. */
export function inputsOf(tool: AnyTool, stored: DrawingInputValues): DrawingInputValues {
  const fits = (name: string) => {
    try {
      return Boolean(checkInputs(tool, { [name]: stored[name] }));
    } catch {
      return false;
    }
  };
  return checkInputs(tool, Object.fromEntries(Object.entries(stored).filter(([name]) => fits(name))));
}
