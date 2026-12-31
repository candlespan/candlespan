import type { Frame } from '../module-types.ts';
import type { Alert } from './types.ts';

/** CSS pixels from one label to the next: with a finger, and where there is only a mouse. */
export const TARGET = 44;
export const TIGHT = 26;
/** Of what is painted. */
export const HEIGHT = 22;
/** From the label to the upper and the lower edge. */
const EDGE = 4;

export interface Placed {
  readonly alert: Alert;
  /** What the line shows, which is another price than that of the alert while somebody moves it. */
  readonly price: number;
  /** Inside of the plot. */
  readonly y: number;
}

/** One label for one alert, or a count for several that stand too near to each other. */
export interface Label {
  readonly placed: readonly Placed[];
  /** Its middle. */
  readonly x: number;
  readonly y: number;
}

/** Those with a line in this frame, from the highest price down. */
export function placedIn(
  alerts: readonly Alert[],
  priceOf: (alert: Alert) => number,
  { height, y }: Pick<Frame, 'height' | 'y'>,
): Placed[] {
  return alerts
    .map((alert) => ({ alert, price: priceOf(alert), y: y(priceOf(alert)) }))
    .filter((each) => each.y >= 0 && each.y <= height) // a price without a place is NaN
    .sort((a, b) => a.y - b.y);
}

/** Near the middle, below the legend, and never outside of the plot. */
export function labelsOf(
  placed: readonly Placed[],
  { width, height, legendHeight }: Pick<Frame, 'width' | 'height' | 'legendHeight'>,
  room: number,
): Label[] {
  const [top, bottom] = [legendHeight + EDGE + HEIGHT / 2, height - EDGE - HEIGHT / 2];
  if (top > bottom) {
    return [];
  }
  const groups: Placed[][] = [];
  for (const each of placed) {
    const group = groups.at(-1);
    if (group && each.y - group[0]!.y < room) {
      group.push(each);
    } else {
      groups.push([each]);
    }
  }
  const labels = groups.map((group) => ({
    placed: group,
    x: width / 2,
    y: Math.min(bottom, Math.max(top, group[0]!.y)),
  }));
  // Two that the edge has pushed together are one.
  return labels.reduce<Label[]>((all, label) => {
    const before = all.at(-1);
    if (!before || label.y - before.y >= HEIGHT) {
      return [...all, label];
    }
    return [...all.slice(0, -1), { ...before, placed: [...before.placed, ...label.placed] }];
  }, []);
}
