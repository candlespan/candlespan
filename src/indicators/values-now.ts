import type { Layer, ModuleChart } from '../module-types.ts';
import type { Language } from '../types.ts';
import { KeptValues } from './kept-values.ts';
import type { RowSays } from './later-row.ts';
import { MarkTexts } from './mark-texts.ts';
import type { OtherBars } from './other-bars.ts';
import type { About, Indicator, InputValues, Values } from './define.ts';

/** What a layer is told. */
export type Data = Parameters<NonNullable<Layer['update']>>[0];

/** So many times its warmup an indicator without a newest value asks for. Some never have one. */
const MOST_WARMUPS = 10;

/** The number of bars before the first right value. */
function warmupOf(indicator: Indicator, inputs: InputValues, about: About): number {
  const warmup = indicator.warmup(inputs, about);
  // Compared with NaN nothing would be hidden.
  if (!(warmup >= 0)) {
    throw new RangeError(`warmup has to give a number from 0 on, not ${warmup}`);
  }
  return Math.ceil(warmup);
}

/** The symbol is a copy: the chart goes on with its own one, whatever foreign code writes. */
export const aboutOf = ({ complete, symbol, interval }: Data): About => ({
  complete,
  symbol: Object.freeze({ ...symbol, intervals: Object.freeze([...symbol.intervals]) }),
  interval,
});

/** Whether all is the same that a warmup can depend on besides the inputs. */
const isAbout = (before: Data | null, now: Data) =>
  (['symbol', 'complete', 'interval'] as const).every((name) => before?.[name] === now[name]);

/** So many bars at the front, and all else that their values depend on, are what they were. 0 if nobody says it, or if that cannot be right. */
function sameIn(before: Data | null, now: Data): number {
  const { changedFrom = 0 } = now;
  if (!before || !isAbout(before, now)) {
    return 0;
  }
  const [old, { bars }] = [before.bars, now];
  const isRight =
    bars.length >= old.length && old.length >= changedFrom && [0, changedFrom - 1].every((at) => bars[at] === old[at]);
  return isRight ? changedFrom : 0;
}

/**
 * Why nothing can be seen of an indicator that has not failed: no line has a value anywhere, although `warmup` bars are there. Null
 * while there is one. Most often the bars were not found by their time. Marks alone say nothing: most bars have none.
 */
export function flawOfNothing(plots: Indicator['plots'], values: Values, warmup: number): Error | null {
  const lines = Object.entries(plots).flatMap(([plot, { type }]) =>
    type === 'mark' ? [] : [values[plot] ?? new Float64Array()],
  );
  const count = lines[0]?.length ?? 0;
  return count > warmup && lines.every((line) => line.every(Number.isNaN))
    ? new RangeError(`it gave no value for any of ${count} bars`)
    : null;
}

/** The values of an indicator that calculates in the frame that shows them. */
export class ValuesNow {
  history = 0; // the warmup of these inputs, once it was asked for, or more while the newest value is missing. Until then 0
  failed = false;
  private warmup: number | undefined; // undefined until it was asked for
  private saidNothing = false; // that it has no value anywhere, which `report` has heard
  private readonly indicator: Indicator;
  private readonly report: (cause: unknown) => void;
  private readonly others: OtherBars | undefined;
  private readonly kept: KeptValues;
  private inputs: InputValues;
  private data: Data | null = null;
  private values: Values | null | undefined; // undefined until somebody needs them, null if they cannot be had
  private texts = new MarkTexts(); // of the marks in `values`

  constructor(indicator: Indicator, inputs: InputValues, report: (cause: unknown) => void, others?: OtherBars) {
    this.indicator = indicator;
    this.inputs = inputs;
    this.report = report;
    this.others = others;
    this.kept = new KeptValues(indicator);
  }

  get newest(): number {
    return (this.data?.bars.length ?? 0) - 1;
  }

  get unconfirmed(): number {
    const { bars = [] } = this.data ?? {};
    const own = bars.length - (bars.at(-1)?.closed ? 0 : 1);
    const first = Math.min(own, this.others?.open ?? own);
    return first < bars.length ? first : -1;
  }

  textAt(value: number): string | undefined {
    return this.texts.textAt(value);
  }

  /** Whether another symbol can still change the values of this bar. */
  isOpen(at: number): boolean {
    return at >= (this.others?.open ?? Infinity);
  }

  /** `history`, or more where another symbol lacks bars before the first visible one, which is at `from`. */
  historyAt(from: number): number {
    const { history, warmup = 0, others } = this;
    return Math.max(history, others?.back(from, warmup + 1, MOST_WARMUPS * warmup) ?? 0);
  }

  /** Whether it can be a sum from the first bar on. Nobody reads the values of a hidden one, so its warmup is asked for here. */
  needsAll(): boolean {
    const { indicator, inputs, data } = this;
    if (this.warmup !== undefined) {
      return !this.warmup;
    }
    // The other symbols are only asked for once somebody wants to see the values.
    const barsOf = () => {
      throw new Error();
    };
    try {
      return !data || !warmupOf(indicator, inputs, { ...aboutOf(data), barsOf });
    } catch {
      return true; // `read` reports it, if it is a failure
    }
  }

  /** Of the other symbols that it is calculated with. */
  get symbols(): readonly string[] {
    return this.others?.names ?? [];
  }

  /** Only while something is wrong with another symbol, or on its way. */
  row(index: number, words: { text: ModuleChart['text']; language: Language }): RowSays | undefined {
    const values = this.read(); // first: it asks for them
    const note = this.others?.note(words);
    return (
      note && { values, at: index, late: false, note, always: true, press: this.others!.canTryAgain ? 'try' : null }
    );
  }

  press(): void {
    this.others?.again();
  }

  destroy(): void {
    this.others?.destroy();
  }

  setInputs(inputs: InputValues): void {
    this.inputs = inputs;
    this.failed = false;
    this.values = undefined;
    this.history = 0;
    this.warmup = undefined;
    this.kept.changed(0);
    this.others?.forget();
  }

  update(data: Data): void {
    const { data: before } = this;
    this.data = data;
    const isSameAbout = isAbout(before, data);
    const isSame = isSameAbout && before?.bars === data.bars;
    // Another symbol has a new price, and this one does not ask for that.
    if (isSame && !this.others?.hasNews) {
      return;
    }
    this.values = undefined;
    // Nobody reads the values of a hidden one, so with each new price it would lose what it knows.
    if (!isSameAbout) {
      this.history = 0;
      this.warmup = undefined;
    }
    this.kept.changed(sameIn(before, data));
  }

  /** Calculated once for the same bars and inputs. Null after a failure: an old value never stays. */
  read(): Values | null {
    const { indicator, data, inputs, others } = this;
    if (this.values !== undefined || !data) {
      return this.values ?? null;
    }
    // First, because the report of a failure runs code of the page, which may set other inputs.
    this.values = null;
    this.history = 0;
    this.warmup = undefined;
    // The indicator is code of the page too. If it sets other inputs, this result is not theirs, and is thrown away.
    const isCurrent = () => inputs === this.inputs && data === this.data;
    others?.begin();
    try {
      const about = {
        ...aboutOf(data),
        ...(others && ({ barsOf: (rules, symbol) => others.at(rules, symbol, data) } satisfies Partial<About>)),
      };
      const history = warmupOf(indicator, inputs, about);
      if (!isCurrent()) {
        return null;
      }
      this.history = this.warmup = history;
      const { values, texts } = this.kept.read(data.bars, inputs, about, history);
      if (!isCurrent()) {
        return null;
      }
      this.values = values;
      this.texts = texts;
      // Counting bars is not enough for an RSI while the price stands still. The chart asks for one page after the other.
      const { length } = data.bars;
      // Most bars have no mark.
      const isMissing =
        !others?.explains &&
        Object.entries(indicator.plots).some(
          ([plot, { type }]) => type !== 'mark' && Number.isNaN(values[plot]![length - 1]),
        );
      if (isMissing && length > history) {
        this.history = Math.min(length, MOST_WARMUPS * history);
      }
      this.failed = false;
      // Not while older bars are on their way that may have one.
      const isAll = about.complete || length >= MOST_WARMUPS * history;
      const flaw = isMissing && isAll ? flawOfNothing(indicator.plots, values, history) : null;
      const isNews = flaw && !this.saidNothing;
      this.saidNothing = flaw !== null;
      if (isNews) {
        this.report(flaw);
      }
    } catch (cause) {
      // Only the first one in a row: with live prices there would be one for every tick.
      const isNew = !this.failed;
      if (isCurrent()) {
        this.failed = true;
      }
      if (isNew) {
        this.report(cause);
      }
    }
    others?.settle(this.failed);
    return this.values;
  }
}
