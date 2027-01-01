import type { Bar } from '../types.ts';
import type { About, Indicator, InputValues } from './define.ts';
import type { PlotValues } from './later.ts';
import type { Memory } from './memory.ts';

/** Gives the values of the bars that follow those that `memory` knows of. With a new memory they are all. */
export type Formula<Inputs = InputValues> = (
  bars: readonly Bar[],
  inputs: Inputs,
  about: About,
  memory: Memory,
) => Record<string, PlotValues>;

/** By the function and not by the indicator: one that a page has made of ours with a `calculate` of its own is not in here. */
const formulas = /* @__PURE__ */ new WeakMap<Indicator['calculate'], Formula>();

export const formulaOf = (calculate: Indicator['calculate']): Formula | undefined => formulas.get(calculate);

/** `calculate` gives for all bars what this formula gives piece by piece. */
export function setFormula(calculate: Indicator['calculate'], formula: Formula | undefined): void {
  if (formula) {
    formulas.set(calculate, formula);
  }
}
