import type { ModuleChart } from '../../module-types.ts';
import { formatTime } from '../../scale/time-labels.ts';
import { ofOwnTimes, type AnyTool } from '../tools/define.ts';
import type { DrawingPoint, StoredDrawing } from '../types.ts';

/** How this chart writes. */
export interface Words extends Pick<ModuleChart, 'text'> {
  /** As the price axis. */
  format(price: number): string;
  /** '+4.50%' for 4.5. */
  percent(change: number): string;
  /** '1,618' for 1.618 in German, or with so many decimals. */
  number(value: number, decimals?: number): string;
}

/** 'Trend line, 47.30 to 50.80' */
export function titleOf(
  { points: all }: Pick<StoredDrawing, 'points'>,
  tool: AnyTool,
  { text, format }: Pick<Words, 'text' | 'format'>,
): string {
  if (tool.price === 'none') {
    return text(tool.name);
  }
  const points = ofOwnTimes(all, tool);
  const [name, from, to] = [text(tool.name), format(points[0]!.price), format(points.at(-1)!.price)];
  return points.length > 1 ? text('{tool}, {from} to {to}', { tool: name, from, to }) : `${name}, ${from}`;
}

/** 'Mar 12, 2026, 14:30', on the clock of the chart. `isGuess`: nobody knows yet whether a bar will stand there. */
export const timeOfPoint = (
  { time, interval }: DrawingPoint,
  isGuess: boolean,
  timezone: string,
  locale: string | undefined,
  date?: 'needed',
): string => `${isGuess ? '≈ ' : ''}${formatTime(time, interval, timezone, locale, date)}`;
