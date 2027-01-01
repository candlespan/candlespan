import {
  flawOfDefinition,
  type PlotFill,
  type IndicatorDefinition,
  type InputDefinitions,
  type Plot,
  type InputValuesOf,
} from '../definition.ts';
import type { OtherSymbolRules } from '../module-types.ts';
import type { Bar, Interval, SymbolInfo } from '../types.ts';
import { copyOfDefinition, flawOfFields } from './copy.ts';
import { formulaOf, setFormula } from './formulas.ts';
import { checkedLater, type LaterIndicator, type PlotValues } from './later.ts';

export { checkInputs, english } from '../definition.ts';
export type {
  PlotFill,
  IndicatorDefinition,
  InputDefinition,
  InputDefinitions,
  InputValue,
  InputValues,
  Plot,
  InputValuesOf,
} from '../definition.ts';

/** What a calculation knows besides the bars. */
export interface About {
  /** The first bar is where history begins. */
  readonly complete: boolean;
  readonly symbol: Readonly<SymbolInfo>;
  readonly interval: Interval;
  /**
   * The bars of another symbol: one for each of `bars` that begins at the same time, and null where it has none. `rules` is `otherSymbols` of
   * `@candlespan/core/other-symbols`. While it loads all are null, and `calculate` runs again with each of its prices. `calculate`
   * always has it on a chart. It is optional for `run`, which has none, and for a test of yours.
   */
  readonly barsOf?: ((rules: OtherSymbolRules, symbol: string) => readonly (Bar | null)[]) | undefined;
}

/** By plot, one number per bar, NaN where nothing is shown. That of a mark stands for its text. Not public. */
export type Values = Readonly<Record<string, Float64Array>>;

/** What an indicator can say about its inputs besides their limits. */
export interface Rules<D extends InputDefinitions = InputDefinitions> {
  /** For a rule between inputs. Returns what is wrong, or null. */
  validate?(inputs: InputValuesOf<D>): string | null;
  /**
   * For a list that was saved with an earlier version, where an input had another name or meant something else:
   * `(saved) => ({ ...saved, length: saved.period ?? saved.length })`. It gets what was saved by any version, also by this one. What it
   * returns is read like the rest: a value that does not fit takes the default, and a name that is gone goes. Not for `initial`.
   */
  read?(saved: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>>;
}

/** One that the chart calculates in the frame that shows it. */
export interface Indicator<Id extends string = string, D extends InputDefinitions = InputDefinitions>
  extends IndicatorDefinition<Id, D>, Rules<D> {
  /**
   * How many bars have to come before a bar until its values are right. They are hidden before, unless history begins there.
   * `about` is for one that counts in time and not in bars.
   */
  warmup(inputs: InputValuesOf<D>, about: About): number;
  /**
   * A pure function: one number per bar for every plot, a text for a mark, NaN or null for none.
   * While a plot other than a mark has none at the newest bar, the chart loads older bars, up to ten times the `warmup`.
   * `about.complete` is false while older bars exist that are not loaded. Only an indicator needs it whose values can depend
   * on them for longer than its `warmup`. The symbol is a frozen copy.
   */
  calculate(bars: readonly Bar[], inputs: InputValuesOf<D>, about: About): Record<string, PlotValues>;
}

function flawOf(indicator: Indicator): string | null {
  const works = typeof indicator.warmup === 'function' && typeof indicator.calculate === 'function';
  return (
    flawOfFields(indicator) ??
    flawOfDefinition(indicator) ??
    (works ? null : 'needs the functions warmup and calculate')
  );
}

/** Its plots name its own inputs. */
export interface OwnInputs<D extends InputDefinitions> {
  readonly plots: Readonly<Record<string, Plot<keyof D & string>>>;
  readonly fills?: readonly PlotFill<keyof D & string>[] | undefined;
}

/** An indicator whose plots name its own inputs. */
export type Defined<Id extends string, D extends InputDefinitions> = Indicator<Id, D> & OwnInputs<D>;

/** The same for one whose values come later. */
export type DefinedLater<Id extends string, D extends InputDefinitions> = LaterIndicator<Id, D> & OwnInputs<D>;

/**
 * For one with `calculate`, and for one with `run`. Throws for a definition that cannot work. The result is frozen, because all
 * charts of a page share it.
 */
export function defineIndicator<const Id extends string, const D extends InputDefinitions>(
  definition: DefinedLater<Id, D>,
): DefinedLater<Id, D>;
export function defineIndicator<const Id extends string, const D extends InputDefinitions>(
  definition: Defined<Id, D>,
): Defined<Id, D>;
export function defineIndicator(definition: Indicator | LaterIndicator): Indicator | LaterIndicator {
  const { calculate, run } = definition as Partial<Indicator & LaterIndicator>;
  if (!calculate === !run) {
    throw new RangeError(`Indicator "${definition.id}": needs either calculate or run`);
  }
  if (run) {
    return checkedLater(definition as LaterIndicator);
  }
  const indicator = definition as Indicator;
  const flaw = flawOf(indicator);
  if (flaw) {
    throw new RangeError(`Indicator "${indicator.id}": ${flaw}`);
  }
  const bound = indicator.calculate.bind(indicator);
  setFormula(bound, formulaOf(indicator.calculate));
  return Object.freeze({ ...copyOfDefinition(indicator), warmup: indicator.warmup.bind(indicator), calculate: bound });
}
