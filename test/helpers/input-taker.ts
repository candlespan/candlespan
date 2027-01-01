import type { ChartModule, TakenInput } from '../../src/module-types.ts';
import { pointInput } from '../../src/point-input.ts';
import { takenInput, type TakenInputOptions } from './taken-input.ts';

export interface InputTakerOptions extends Omit<TakenInputOptions, 'onPress' | 'onRelease'> {
  name?: string;
  points?: number; // then it ends itself
  atOnce?: boolean; // it takes the input in `attach`
  fails?: boolean; // `press` throws
}

/** A module that takes the input when a test says so. `heard` is what `takenInput` writes down, also of the ones before. */
export function inputTaker({ name = 'taker', points = Infinity, atOnce, fails, ...options }: InputTakerOptions = {}) {
  const heard: string[] = [];
  let taken: TakenInput | undefined;
  let start = () => {};
  const module: ChartModule = {
    name,
    attach({ takeInput }) {
      start = () => {
        let left = points;
        const isLast = () => {
          if (fails) {
            throw new Error('press fails');
          }
          if (!--left) {
            taken!.end();
          }
        };
        const input = takenInput({ ...options, onPress: isLast, onRelease: isLast });
        input.heard.push = (...told) => heard.push(...told);
        taken = takeInput(pointInput(input));
      };
      if (atOnce) {
        start();
      }
    },
  };
  return Object.assign(module, {
    heard,
    start: () => start(),
    end: () => taken?.end(),
    cross: (at: Parameters<TakenInput['cross']>[0]) => taken?.cross(at),
  });
}
