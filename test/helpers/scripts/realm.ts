import vm from 'node:vm';
import type { StepName } from '../../../src/run/seal.ts';

export interface RealmOptions {
  /** As without our policy. */
  textAsCode?: boolean;
  /** The steps of the sealing to leave out, for a part that is `seal-entry.ts`. 'all': not sealed. */
  without?: readonly StepName[] | 'all';
}
export interface Started {
  readonly global: object;
  run(closes: readonly number[]): Record<string, number[]>;
}

/** Runs `part` and then the program, see `startText`. */
export const realm = (part: string, code: string, options?: RealmOptions): Started | { unreadable: string } =>
  startText(`${part}\ncandlespan(function (exports, require) {r7f: {${code}\nbreak r7f; }})`, options);

/**
 * Runs a whole text in a realm of its own, which has `origin`, `performance`, `setTimeout`, the handler `onerror` of a
 * Worker, and, as under our policy, no text as code.
 */
export function startText(
  text: string,
  { textAsCode = false, without }: RealmOptions = {},
): Started | { unreadable: string } {
  let script: vm.Script;
  try {
    script = new vm.Script(text);
  } catch (error) {
    return { unreadable: String(error) };
  }
  const global = vm.createContext(vm.constants.DONT_CONTEXTIFY, {
    codeGeneration: { strings: textAsCode, wasm: textAsCode },
  });
  // Made in there. The sealing freezes what it takes away with all that hangs on it, and that must not be this process.
  vm.runInContext("origin = 'null'; performance = { now: () => Date.now() }; setTimeout = function () {}", global);
  const handler = '{ get: () => handler, set(value) { handler = value }, configurable: true }';
  vm.runInContext(`{ let handler = null; Object.defineProperty(globalThis, 'onerror', ${handler}) }`, global);
  Object.assign(global, { without });
  const run = script.runInContext(global) as Started['run'];
  return { global, run: (closes) => structuredClone(run(closes)) };
}
