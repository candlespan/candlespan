import { isPlace, noPlace } from '../controls/place.ts';
import { isObject } from '../tell-page.ts';
import type { AnyTool } from './tools/define.ts';
import type { DrawingsLiveOptions } from './types.ts';

const isTool = (tool: unknown): tool is AnyTool =>
  isObject(tool) && typeof (tool as AnyTool).id === 'string' && typeof (tool as AnyTool).shapes === 'function';

/** `current` with `changes`. Throws for what does not fit. */
export function withOptions(
  current: Partial<DrawingsLiveOptions>,
  changes: Partial<DrawingsLiveOptions>,
): Required<DrawingsLiveOptions> {
  if (!isObject(changes)) {
    throw new TypeError('drawings: options must be an object');
  }
  const {
    available,
    controls = true,
    place = 'left',
    magnet = true,
    keyboard = true,
    ...others
  } = { ...current, ...changes };
  const [unknown] = Object.keys(others);
  if (unknown !== undefined) {
    throw new TypeError(`drawings: unknown option "${unknown}"`);
  }
  if (!Array.isArray(available) || !available.every(isTool)) {
    throw new TypeError('drawings: "available" must be a list of tools');
  }
  const twice = available.find(({ id }, i) => available.findIndex((each) => each.id === id) !== i);
  if (twice) {
    throw new TypeError(`drawings: "${twice.id}" is in "available" twice`);
  }
  const odd = available.find(({ points, maxPoints = points }) => !(Number.isInteger(maxPoints) && maxPoints >= points));
  if (odd) {
    throw new TypeError(`drawings: "maxPoints" of "${odd.id}" has to be a whole number that is not below "points"`);
  }
  const loose = available.find(({ freehand, maxPoints = 0 }) => freehand && maxPoints < 2);
  if (loose) {
    throw new TypeError(`drawings: "${loose.id}" is drawn freehand and needs "maxPoints", at least 2`);
  }
  const lost = available.find(({ points, timeFrom = {} }) =>
    Object.entries(timeFrom).some(
      ([to, from]) => Number(to) >= points || from! >= points || timeFrom[from!] !== undefined,
    ),
  );
  if (lost) {
    throw new TypeError(`drawings: "timeFrom" of "${lost.id}" has to take times from points that have their own`);
  }
  for (const [name, value] of Object.entries({ controls, magnet, keyboard })) {
    if (typeof value !== 'boolean') {
      throw new TypeError(`drawings: "${name}" must be a boolean, got ${typeof value}`);
    }
  }
  if (place !== 'left' && !isPlace(place)) {
    throw new TypeError(`drawings: ${noPlace(place)}`);
  }
  return { available: [...available], controls, place, magnet, keyboard };
}
