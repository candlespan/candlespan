import type { Problem } from '../scripts/messages.ts';
import { LIBRARY, type Made, type Takes } from './library.ts';
import { lineIn, RUN_TEXTS } from './problem.ts';

export interface Guard {
  /** What `require('@candlespan/scripts/sdk')` gives: `script` and the functions of `LIBRARY`. Made for this run, and frozen. */
  readonly library: object;
  /** `history` of the definition, before `start` is called. */
  knows(history: unknown): void;
  /** `start` has returned. Throws if it has broken a rule and caught our error. */
  started(): void;
  /** After each bar. Throws if a function was not called, and if a rule was broken and the script has caught our error. */
  barDone(): void;
  /** The first rule that the script has broken, or null. */
  broken(): Problem | null;
  /** Notes a problem of ours, if there is none yet, and throws it into the script. */
  stop(problem: Omit<Problem, 'line'>): never;
}

type Said = keyof typeof RUN_TEXTS;

const isLength = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 1;
const isNothing = (given: readonly unknown[]) => given.every((value) => value === undefined);
const isNumber = (value: unknown) => typeof value === 'number';

/** What is wrong with the brackets that a function is made with. `total(20)` was meant as `sum(20)`, so too much is wrong too. */
const MADE: Record<Made, (given: readonly unknown[]) => Said | null> = {
  length: ([length]) => (isLength(length) ? null : 'length'),
  'length or nothing': (given) => (isNothing(given) || isLength(given[0]) ? null : 'length'),
  'two lengths': ([left, right]) => (isLength(left) && isLength(right) ? null : 'lengths'),
  nothing: (given) => (isNothing(given) ? null : 'nothing'),
};

const isBar = (value: unknown) => {
  const { high, low, close } = Object(value) as Record<string, unknown>;
  return [high, low, close].every(isNumber);
};

/** What is wrong with what it is called with for a bar. A condition is no other value that counts as false: `bar.newday` would be false for ever. */
const TAKES: Record<Takes, (given: readonly unknown[]) => Said | null> = {
  number: ([value]) => (isNumber(value) ? null : 'number'),
  'two numbers': ([a, b]) => (isNumber(a) && isNumber(b) ? null : 'two'),
  bar: ([bar]) => (isBar(bar) ? null : 'bar'),
  condition: ([condition]) => (typeof condition === 'boolean' ? null : 'condition'),
  'condition and number': ([condition, value]) =>
    typeof condition !== 'boolean' ? 'condition' : isNumber(value) ? null : 'number',
};

export function guard(first: number): Guard {
  const made: { readonly name: string; readonly line: number | null; calls: 'none' | 'begun' | 'done' }[] = [];
  let inStart = true;
  let hasAll = false;
  let broken: Problem | null = null;

  /** The line of the program that has called us. */
  const here = () => lineIn(new Error().stack, first);
  const stop = (problem: Omit<Problem, 'line'>, line?: number | null): never => {
    // Only for the first one: a script can catch this at each of ten thousand calls, and a stack takes time to read.
    broken ??= { ...problem, line: line === undefined ? here() : line };
    throw new Error(problem.text);
  };
  const barDone = () => {
    if (broken) {
      stop(broken);
    }
    const missing = made.find(({ calls }) => calls !== 'done');
    if (missing) {
      stop({ text: RUN_TEXTS.once, values: { name: missing.name } }, missing.line);
    }
    for (const each of made) {
      each.calls = 'none';
    }
  };

  const counted =
    (name: string) =>
    (...lengths: number[]) => {
      const { made: brackets, takes, make } = LIBRARY[name]!;
      const values = { name };
      const flaw = inStart ? MADE[brackets](lengths) : 'made';
      if (flaw) {
        stop({ text: RUN_TEXTS[flaw], values });
      }
      if (name === 'total' && !hasAll) {
        stop({ text: RUN_TEXTS.history, values });
      }
      const next = make(...lengths) as (...given: unknown[]) => number | boolean;
      // As if it had been called: a call in `start` belongs to no bar.
      const it: (typeof made)[number] = { name, line: here(), calls: 'done' };
      made.push(it);
      return (...given: unknown[]) => {
        if (it.calls !== 'none') {
          stop({ text: RUN_TEXTS.once, values });
        }
        const wrong = TAKES[takes](given);
        if (wrong) {
          stop({ text: RUN_TEXTS[wrong], values });
        }
        // With a full stack `next` throws, the script can catch that, and nobody knows how far it came. So one that has only begun is broken.
        it.calls = 'begun';
        const result = next(...given);
        it.calls = 'done';
        return result;
      };
    };
  const functions = Object.keys(LIBRARY).map((name) => [name, Object.freeze(counted(name))]);
  const script = Object.freeze((definition: unknown) => definition);

  return {
    library: Object.freeze({ script, ...Object.fromEntries(functions) }),
    knows(history) {
      hasAll = history === 'all';
    },
    started() {
      inStart = false;
      barDone();
    },
    barDone,
    broken: () => broken,
    stop,
  };
}
