import type { IndicatorDefinition, InputDefinitions, InputValuesOf } from '../definition.ts';
import { defineIndicator, type About, type Defined, type Indicator, type OwnInputs, type Rules } from './define.ts';
import { setFormula, type Formula } from './formulas.ts';
import { Memory } from './memory.ts';

type Definition<Id extends string, D extends InputDefinitions> = IndicatorDefinition<Id, D> &
  Rules<D> &
  OwnInputs<D> & {
    warmup(inputs: InputValuesOf<D>, about: About): number;
    calculate: Formula<InputValuesOf<D>>;
  };

/** The bars that decide a value besides its own one. */
export interface Reach {
  /** So many before it, and never an older one. */
  readonly before: number;
  /** A sum is taken in blocks from the first bar on. The place of a bar in its block decides how the sum is rounded. */
  readonly block?: number;
}

/**
 * One of our own indicators: with a new price the chart calculates only what that changes. With `reachOf` its formula needs no memory,
 * and gets the bars before the new ones again.
 */
/* @__NO_SIDE_EFFECTS__ */
export function defineLive<const Id extends string, const D extends InputDefinitions>(
  definition: Definition<Id, D>,
  reachOf?: (inputs: InputValuesOf<D>) => Reach,
): Defined<Id, D> {
  const whole = definition.calculate;
  const formula: typeof whole = (bars, inputs, about, memory) => {
    const { before, block } = reachOf!(inputs);
    const { all, skip } = memory.window(bars, before, block);
    const plots = Object.entries(whole(all, inputs, about, memory)) as [string, readonly number[]][];
    return Object.fromEntries(plots.map(([plot, values]) => [plot, values.slice(skip)]));
  };
  const calculate: Defined<Id, D>['calculate'] = (bars, inputs, about) => {
    const memory = new Memory();
    const plots = whole(bars, inputs, about, memory);
    if (memory.flaw) {
      throw new Error(memory.flaw);
    }
    return plots;
  };
  setFormula(calculate as Indicator['calculate'], (reachOf ? formula : whole) as Formula);
  return defineIndicator<Id, D>({ ...definition, calculate });
}
