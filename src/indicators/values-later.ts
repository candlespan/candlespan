import type { Clock } from '../clock.ts';
import type { Checked } from './answer.ts';
import { carry, fitOf, type Answered } from './carry.ts';
import type { InputValues, Values } from './define.ts';
import { changedByOlder } from './older-values.ts';
import { startRun, type RunEnd } from './later-run.ts';
import { runInputs, type LaterIndicator, type ShownText } from './later.ts';
import { Lateness, type Look } from './lateness.ts';
import { MarkTexts } from './mark-texts.ts';
import { aboutOf, flawOfNothing, type Data } from './values-now.ts';
import { barsFor, isBehind, isNews, type Asked, type Outcome } from './when-to-ask.ts';

/** What the row has to say besides the numbers. */
export type Says =
  | { readonly is: 'nothing' | 'calculating' | 'loading older' | 'too much' | 'failed' }
  | { readonly is: 'problem' | 'note'; readonly text: ShownText };

export interface LaterReading {
  /** One per bar of the last `update`, NaN for none. Null: no value anywhere. */
  readonly values: Values | null;
  readonly says: Says;
  /** The place of the newest bar of the last run, -1 for none. With runs: 'close' it is the last one that had closed. */
  readonly newest: number;
  /** The same place while the run has not got that bar as closed, else -1. Its values can still go. */
  readonly unconfirmed: number;
  /**
   * With runs: 'price' the value there is not in `values` for 'none' and 'too slow'. With 'close' it belongs to its bar, and only
   * the row must not name it as the last one.
   */
  readonly look: Look;
  /** Which button leads on: 'try' after a failure, 'start' for a problem with `again: 'press'`. */
  readonly press: 'try' | 'start' | null;
  /** Older bars have changed a value that was shown. Until another symbol, interval or input. */
  readonly changed: boolean;
}

export interface Around {
  readonly clock: Clock;
  random(): number;
  redraw(): void;
  report(cause: unknown): void;
  /** The first of its answers in a row that has no value for any bar. */
  nothing?(cause: Error): void;
}

/** The one call that is on its way. */
interface Run extends Asked {
  /** The button that began it, null for none. */
  readonly pressed: LaterReading['press'];
  since: number | null;
  stop(): void;
}

/** The chart loads no more than this for one study. */
const MOST_BARS = 50_000;
const RETRIES = [2000, 10_000, 60_000];
/** A frame that is later than this comes after a time without frames. */
const NO_FRAMES = 250;
/** So long the first answer may take before the row says that it is on its way. */
const PATIENCE = 1000;

/** The values of a study that answers later: asks for them one run at a time, and keeps what still counts. */
export class ValuesLater {
  private readonly study: LaterIndicator;
  private readonly around: Around;
  private readonly lateness: Lateness;
  private inputs: InputValues;
  private data: Data | null = null;
  private sent: readonly Data['bars'][number][] = []; // what a run would get now
  private asked: Asked | null = null; // the last call for this symbol, interval and inputs
  private askedAt: number | null = null; // the first one
  private run: Run | null = null;
  private outcome: Outcome | null = null;
  private kept: (Answered & Pick<Extract<Checked, { type: 'values' }>, 'note'>) | null = null;
  private texts = new MarkTexts(); // of the marks in `kept`, the same number for the same text in the next answer
  private since: number | null = null; // the first price that `kept` lacks
  private warmup = 0; // of the last answer
  private hasChanged = false; // by older bars
  private retries = 0;
  private reported = false;
  private saidNothing = false; // that an answer had no value, which `around` has heard
  private stopStart: (() => void) | null = null;
  private stopRetry: (() => void) | null = null;
  private stopLook: (() => void) | null = null;
  private lookAt = Infinity; // when `reading` is another one without a call of the chart
  private reading: LaterReading | null = null;

  constructor(study: LaterIndicator, inputs: InputValues, around: Around) {
    this.study = study;
    this.inputs = inputs;
    this.around = around;
    this.lateness = new Lateness(study.lag ?? 1000);
  }

  get history(): number {
    const { outcome, data } = this;
    if (outcome?.type !== 'more') {
      return this.warmup;
    }
    return outcome.bars > MOST_BARS || !data || this.isNews() ? 0 : data.bars.length;
  }

  /** The problem that only another symbol, interval or input can solve. */
  get unfit(): ShownText | null {
    const { outcome } = this;
    return outcome?.type === 'problem' && outcome.again === 'change' ? outcome.problem : null;
  }

  update(data: Data): void {
    const { study, around } = this;
    const old = this.data && !isSameAbout(this.data, data) ? this.forget() : null;
    this.data = data;
    this.sent = barsFor(study, data.bars);
    if (data.waited >= NO_FRAMES) {
      this.lateness.restart();
    }
    const now = around.clock.now();
    const sinceOf = (bars: Asked['bars'], since: number | null) =>
      this.sent.length && isBehind(bars, this.sent) ? (since ?? now - data.waited) : null;
    if (this.run) {
      this.run.since = sinceOf(this.run.bars, this.run.since);
    }
    if (this.kept) {
      this.lateness.behind((this.since = sinceOf(this.kept.bars, this.since)), now, false);
    }
    this.askSoon();
    this.changed();
    old?.stop();
  }

  setInputs(inputs: InputValues): void {
    const isSame = runInputs(this.study).every((name) => inputs[name] === this.inputs[name]);
    this.inputs = inputs;
    if (isSame) {
      return;
    }
    const old = this.forget();
    this.askSoon();
    old?.stop();
  }

  /** The chart goes to another symbol or interval. Its bars come later, but nobody wants an answer about these any more. */
  leave(): void {
    this.data = null;
    this.sent = [];
    this.forget()?.stop();
  }

  textAt(value: number): string | undefined {
    return this.texts.textAt(value);
  }

  press(): void {
    if (this.run?.pressed || !this.sent.length) {
      return;
    }
    const { press } = this.read();
    this.succeeded();
    this.start(press ?? 'try');
    this.changed();
    // Nothing else may move the chart now, and the press has to be seen.
    this.around.redraw();
  }

  /** The same object until something has changed. */
  read(): LaterReading {
    // On a busy page a frame can come before the timer.
    if (this.around.clock.now() >= this.lookAt) {
      this.reading = null;
    }
    return (this.reading ??= this.newReading());
  }

  destroy(): void {
    this.leave();
  }

  private newReading(): LaterReading {
    const { kept, data } = this;
    const press = this.run?.pressed ?? this.pressOf();
    const nothing = {
      values: null,
      says: this.says(),
      newest: -1,
      unconfirmed: -1,
      look: 'full',
      press,
      changed: this.hasChanged,
    } as const;
    if (!kept || !data) {
      return nothing;
    }
    const look = this.lateness.look(this.around.clock.now());
    const isShown = look === 'full' || look === 'late';
    // Not `data.bars`: with runs: 'close' the open bar never has a value, also when it has the time of a closed one of before.
    const fit = fitOf(kept.bars, this.sent);
    const values = carry(kept, fit, { bars: data.bars.length, complete: data.complete }, isShown);
    const lists = Object.values(values);
    if (!isShown && this.study.runs === 'price' && fit.newest >= 0) {
      for (const list of lists) {
        list[fit.newest] = NaN;
      }
    }
    const isEmpty = lists.every((list) => list.every(Number.isNaN));
    return {
      ...nothing,
      values: isEmpty ? null : values,
      newest: fit.newest,
      unconfirmed: kept.bars.at(-1)!.closed ? -1 : fit.newest,
      look,
    };
  }

  private pressOf(): LaterReading['press'] {
    const { outcome } = this;
    if (outcome?.type === 'failed') {
      return 'try';
    }
    return outcome?.type === 'problem' && outcome.again === 'press' ? 'start' : null;
  }

  private says(): Says {
    const { outcome, kept, askedAt } = this;
    if (this.run?.pressed) {
      return { is: 'calculating' };
    }
    if (outcome?.type === 'failed') {
      return { is: 'failed' };
    }
    if (outcome?.type === 'problem') {
      return { is: 'problem', text: outcome.problem };
    }
    if (outcome?.type === 'more') {
      return { is: outcome.bars > MOST_BARS ? 'too much' : 'loading older' };
    }
    if (kept && !kept.complete && kept.warmup >= kept.bars.length) {
      return { is: 'loading older' };
    }
    if (kept?.note) {
      return { is: 'note', text: kept.note };
    }
    const isLong = !outcome && askedAt !== null && this.around.clock.now() - askedAt >= PATIENCE;
    return { is: isLong ? 'calculating' : 'nothing' };
  }

  private isNews(): boolean {
    const { asked, sent, data } = this;
    return sent.length > 0 && (!asked || isNews(asked, this.outcome, { bars: sent, complete: data!.complete }));
  }

  /** Not at once: this can be inside of a frame, and the price is painted first. */
  private askSoon(): void {
    if (this.run || this.stopStart || !this.isNews()) {
      return;
    }
    this.stopStart = this.around.clock.after(0, () => {
      this.stopStart = null;
      // The price can be back where it was.
      if (!this.run && this.isNews()) {
        this.start(null);
      }
      this.changed();
    });
  }

  private start(pressed: Run['pressed']): void {
    const { study, inputs, kept, sent: bars, around } = this;
    const about = aboutOf(this.data!);
    const { complete } = about;
    const before = this.run;
    const fit = kept?.complete === complete ? fitOf(kept.bars, bars) : null;
    const known = fit?.shift === 0 ? fit.same : 0;
    const run: Run = { bars, complete, pressed, since: null, stop() {} };
    this.run = this.asked = run;
    this.askedAt ??= around.clock.now();
    before?.stop();
    if (this.run !== run) {
      return;
    }
    const own = Object.freeze(Object.fromEntries(runInputs(study).map((name) => [name, inputs[name]!])));
    const request = { ...about, bars, inputs: own, ...(known && { known }), ...(pressed && { pressed: true }) };
    run.stop = startRun(study, request, around.clock, (end) => this.ended(run, end), this.texts);
    // The study may have ended its own call while it was called.
    if (this.run !== run) {
      run.stop();
    }
  }

  private ended(run: Run, end: RunEnd): void {
    this.run = null;
    const { kept, around } = this;
    this.kept = null;
    this.outcome = 'answer' in end ? end.answer : { type: 'failed' };
    let isNew = false;
    let nothing: Error | null = null;
    if ('failure' in end) {
      isNew = !this.reported;
      this.reported = true;
      if (end.refused) {
        this.cancelRetry();
      } else {
        this.retryLater();
      }
    } else {
      this.succeeded();
      if (end.answer.type === 'values') {
        const { values, warmup } = this.keep(run, end.answer, kept);
        const flaw = flawOfNothing(this.study.plots, values, warmup);
        if (!this.saidNothing) {
          nothing = flaw;
        }
        this.saidNothing = flaw !== null;
      }
    }
    this.texts.tidy(Object.values((this.kept as Answered | null)?.values ?? {}));
    this.askSoon();
    this.changed();
    // Last, because all of this can run code of the page. The signal too: the study may have requests open.
    run.stop();
    around.redraw();
    if ('failure' in end && isNew) {
      around.report(end.failure);
    }
    if (nothing) {
      around.nothing?.(nothing);
    }
  }

  private keep(
    { bars, complete, since }: Run,
    answer: Extract<Checked, { type: 'values' }>,
    kept: Answered | null,
  ): Answered {
    const { lists, from, warmup, note } = answer;
    const whole = (name: string) => {
      const joined = new Float64Array(bars.length).fill(NaN);
      // Colors can be in one of the two alone.
      joined.set(kept?.values[name]?.subarray(0, from) ?? []);
      joined.set(lists[name] ?? [], from);
      return joined;
    };
    const names = Object.keys({ ...(from && kept!.values), ...lists });
    const values = from ? Object.fromEntries(names.map((name) => [name, whole(name)])) : lists;
    this.kept = { bars, complete, warmup, note, values };
    this.hasChanged ||= kept !== null && changedByOlder(kept, this.kept);
    this.warmup = warmup;
    this.since = since;
    this.lateness.behind(since, this.around.clock.now(), true);
    return this.kept;
  }

  private retryLater(): void {
    if (this.stopRetry || this.retries >= RETRIES.length) {
      return;
    }
    const { clock, random } = this.around;
    // Not all charts of a broker at once.
    this.stopRetry = clock.after(RETRIES[this.retries++]! * (0.8 + 0.4 * random()), () => {
      this.stopRetry = null;
      if (!this.run && this.sent.length) {
        this.start(null);
      }
      this.changed();
    });
  }

  private cancelRetry(): void {
    this.stopRetry?.();
    this.stopRetry = null;
  }

  private succeeded(): void {
    this.cancelRetry();
    this.retries = 0;
    this.reported = false;
  }

  /**
   * Nothing of before counts for another symbol, interval or input. The run that it gives back has to be stopped, last: its study
   * can hear of that, and press or destroy.
   */
  private forget(): Run | null {
    const { run } = this;
    this.run = this.asked = this.askedAt = this.outcome = this.kept = this.since = null;
    this.warmup = 0;
    this.texts = new MarkTexts();
    this.hasChanged = false;
    this.stopStart?.();
    this.stopStart = null;
    this.succeeded();
    this.lateness.restart();
    // Nothing of it is painted for long, and a redraw from here would run code of the page with the old bars.
    this.lookAt = Infinity;
    this.changed();
    return run;
  }

  /** For the next `read`, and a timer for what changes without a call of the chart. */
  private changed(): void {
    this.reading = null;
    this.stopLook?.();
    this.stopLook = null;
    const { clock, redraw } = this.around;
    const now = clock.now();
    const isOverdue = now >= this.lookAt;
    this.lookAt = Infinity;
    const silent = this.outcome || this.askedAt === null ? 0 : this.askedAt + PATIENCE - now;
    const next = this.kept ? this.lateness.next(now) : silent;
    if (next && next > 0) {
      this.lookAt = now + next;
      this.stopLook = clock.after(next, () => this.changed());
    }
    // What is painted is too old, whoever has noticed it first.
    if (isOverdue) {
      redraw();
    }
  }
}

const isSameAbout = (a: Data, b: Data) =>
  a.interval === b.interval &&
  (['id', 'name', 'tickSize', 'timezone'] as const).every((name) => a.symbol[name] === b.symbol[name]);
