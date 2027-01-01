import type { ModuleChart } from '../module-types.ts';
import type { InputValues } from './define.ts';
import type { ValueSource } from './indicator-layer.ts';
import { laterRow, type RowSays } from './later-row.ts';
import type { LaterIndicator, ShownText } from './later.ts';
import { ValuesLater, type Around } from './values-later.ts';
import type { Data } from './values-now.ts';

interface AroundLater extends Around {
  readonly text: ModuleChart['text'];
  /** Why there are no values with these inputs, or null. */
  problem(why: ShownText | null): void;
}

/** The values of a study, for the layer that shows them. */
export class LaterSource implements ValueSource {
  readonly failed = false; // its row keeps its title
  private readonly runs: 'close' | 'price';
  private readonly around: AroundLater;
  private readonly values: ValuesLater;
  private last = -1;
  private told: unknown = null;

  constructor(study: LaterIndicator, inputs: InputValues, around: AroundLater) {
    this.runs = study.runs ?? 'close';
    this.around = around;
    const redraw = () => {
      this.tell();
      around.redraw();
    };
    this.values = new ValuesLater(study, inputs, { ...around, redraw });
  }

  get history(): number {
    return this.values.history;
  }

  needsAll(): boolean {
    return this.history === 0;
  }

  get newest(): number {
    return this.values.read().newest;
  }

  get unconfirmed(): number {
    return this.values.read().unconfirmed;
  }

  /** The next bar can open before the study has answered for the last price of this one. */
  isOpen(at: number): boolean {
    return at === this.unconfirmed;
  }

  update(data: Data): void {
    this.last = data.bars.length - 1;
    this.values.update(data);
    this.tell();
  }

  setInputs(inputs: InputValues): void {
    this.values.setInputs(inputs);
    this.tell();
  }

  read() {
    return this.values.read().values;
  }

  textAt(value: number): string | undefined {
    return this.values.textAt(value);
  }

  row(index: number): RowSays {
    return laterRow(this.values.read(), index, this.last, this.runs, this.around.text);
  }

  leave(): void {
    this.values.leave();
    this.tell();
  }

  press(): void {
    this.values.press();
  }

  destroy(): void {
    this.values.destroy();
  }

  private tell(): void {
    const { unfit } = this.values;
    if (unfit === this.told) {
      return;
    }
    this.told = unfit;
    this.around.problem(unfit);
  }
}
