import type { Bar } from '../types.ts';
import { Cells, type Shown } from './cells.ts';
import type { About, Indicator, InputValues } from './define.ts';
import { formulaOf, type Formula } from './formulas.ts';
import { Memory } from './memory.ts';

/** The values of an indicator. For one of ours only the bars that are new are calculated, for one of a page all of them. */
export class KeptValues {
  private readonly indicator: Indicator;
  private readonly formula: Formula | undefined;
  private memory = new Memory();
  private known = 0; // so many bars `memory` has gone through, and their values stay
  private cells: Cells;

  constructor(indicator: Indicator) {
    this.indicator = indicator;
    this.formula = formulaOf(indicator.calculate);
    this.cells = new Cells(indicator, 0);
  }

  /** Only the first `same` bars, and all else that their values depend on, are what they were. */
  changed(same: number): void {
    if (!(same >= this.known)) {
      this.known = 0;
    }
  }

  /** Throws what foreign code throws, and for a result that cannot be used. */
  read(bars: readonly Bar[], inputs: InputValues, about: About, warmup: number): Shown {
    const { formula, indicator } = this;
    const { length } = bars;
    const hidden = about.complete ? 0 : warmup;
    const whole = () => {
      const result = indicator.calculate(bars, inputs, about);
      // Only now, and never the ones of before: foreign code can have asked for the values of other inputs meanwhile.
      const cells = new Cells(indicator, hidden);
      cells.write(result, 0, length, length);
      return cells.shown(length);
    };
    if (!formula) {
      return whole();
    }

    const from = hidden === this.cells.hidden ? this.known : 0;
    this.known = 0; // until it has worked
    if (!from) {
      this.memory = new Memory();
      this.cells = new Cells(indicator, hidden);
    }
    const { memory, cells } = this;
    const goOn = (first: number, end: number, known: Memory) => {
      known.begin();
      cells.write(formula(bars.slice(first, end), inputs, about, known), first, end, length);
    };
    // The newest bar can change with the next price, so nothing is built on it.
    const last = Math.max(from, length - 1);
    if (last > from) {
      goOn(from, last, memory);
    }
    if (memory.isOpen) {
      return whole();
    }
    const trial = memory.copy();
    goOn(last, length, trial);
    this.known = last;
    if (trial.flaw) {
      throw new Error(trial.flaw);
    }
    return cells.shown(length);
  }
}
