import type { Hold, InputRules } from './module-types.ts';
import { PointGesture } from './point-input/gesture.ts';
import type { PointInput } from './point-input/types.ts';

export type { InputRules, TakenInput } from './module-types.ts';
export type { PointInput } from './point-input/types.ts';

const NOTHING: Hold = { move() {}, release() {}, cancel() {} };

/**
 * For `takeInput` of a chart: clicks and drags in the plot of the main pane go to these functions. They are read at once,
 * and what one of them throws is a failure of the module.
 */
export function pointInput(input: PointInput): InputRules {
  const { cursor, move, press, drag, cancel } = input ?? {};
  const isGiven = (each: unknown) => each === undefined || typeof each === 'function';
  if (!press || !cancel || ![press, cancel, move, drag].every(isGiven)) {
    throw new TypeError('pointInput needs press and cancel');
  }
  return (chart) =>
    new PointGesture(
      {
        cursor: cursor === undefined ? undefined : String(cursor),
        move: move && ((at, frame) => chart.run(() => move.call(input, at, frame))),
        press: (at, frame) => chart.run(() => press.call(input, at, frame)),
        drag:
          drag &&
          ((at, frame) => {
            let isNone = false;
            const hold = chart.guard(() => {
              const given = drag.call(input, at, frame);
              isNone = given == null;
              return given ?? NOTHING;
            });
            if (!isNone) {
              return hold;
            }
            hold.cancel('none');
            return null;
          }),
        cancel: (reason) => chart.run(() => cancel.call(input, reason)),
      },
      chart,
    );
}
